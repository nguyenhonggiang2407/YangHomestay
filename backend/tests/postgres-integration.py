#!/usr/bin/env python3
"""Actual PostgreSQL RPC tests. Only an empty, disposable loopback CI database is permitted."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
import json
import os
from pathlib import Path
import subprocess
import threading
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2]
MIGRATIONS = ROOT / "database" / "supabase"
PSQL = ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"]
if os.environ.get("PGHOST") != "127.0.0.1" or os.environ.get("PGDATABASE") != "yanghomestay_ci":
    raise SystemExit("Refusing to run outside the disposable loopback CI database")
if os.environ.get("PGSERVICE") or os.environ.get("PGHOSTADDR"):
    raise SystemExit("Refusing connection overrides")


def query(sql, expected=None):
    result = subprocess.run(PSQL + ["-c", sql], text=True, capture_output=True, timeout=30)
    if expected is None:
        if result.returncode:
            raise AssertionError(result.stderr)
        return result.stdout.strip()
    assert result.returncode != 0 and expected in result.stderr, result.stderr
    return expected


def date(offset):
    return (datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).date() + timedelta(days=offset)).isoformat()


def rpc(customer, unit, start, end, promo=None, adults=2):
    promotion = "NULL" if promo is None else "'" + promo + "'"
    return f"SELECT public.create_booking_atomic({customer}::bigint,{unit}::bigint,'{date(start)}'::date,'{date(end)}'::date,{adults}::smallint,0::smallint,NULL,{promotion});"


assert query("SELECT current_database()") == "yanghomestay_ci"
assert query("SELECT count(*) FROM pg_tables WHERE schemaname='public'") == "0", "DB must be empty"
query("""
DO $$BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END$$;
""")
assert query("SELECT count(*) FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND NOT rolcanlogin AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND rolbypassrls=(rolname='service_role')") == "3", "Unexpected fixture role privileges"
for migration in sorted(MIGRATIONS.glob("[0-9][0-9][0-9]_*.sql")):
    result = subprocess.run(PSQL + ["-f", str(migration)], text=True, capture_output=True, timeout=60)
    assert result.returncode == 0, f"{migration.name}: {result.stderr}"
    print("Applied", migration.name, flush=True)
query("GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO anon,authenticated,service_role; GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role; REVOKE ALL ON public.booking_requests FROM PUBLIC,anon,authenticated,service_role;")
assert query("SELECT count(*) FROM admins WHERE id IN (1,2,3) AND status='inactive'") == "3", "Shared privileged seed accounts must be inactive"
rotated_hash = subprocess.run(["php", "-r", "echo password_hash(bin2hex(random_bytes(32)), PASSWORD_BCRYPT);"],
                              text=True, capture_output=True, check=True, timeout=15).stdout
assert rotated_hash.startswith("$2y$"), "Fixture bcrypt hash not generated"
query(f"UPDATE admins SET password_hash='{rotated_hash}',status='active' WHERE id=2;")
query("UPDATE admins SET email='custom-staff@example.invalid',status='active' WHERE id=3;")
query("UPDATE admins SET username='ci-renamed-admin',status='active' WHERE id=1;")
query("INSERT INTO admins(id,username,email,password_hash,full_name,role) SELECT 9900201,'ci-custom-owner','ci-owner@example.invalid',password_hash,'CI custom owner','super_admin' FROM admins WHERE id=1")
admin_digest = query("SELECT md5(string_agg(row_to_json(a)::text,'|' ORDER BY id)) FROM admins a")
booking_digest = query("SELECT md5(string_agg(row_to_json(b)::text,'|' ORDER BY id)) FROM bookings b")
query((MIGRATIONS / "017_disable_shared_seed_accounts.sql").read_text(encoding="utf-8"))
assert query("SELECT md5(string_agg(row_to_json(a)::text,'|' ORDER BY id)) FROM admins a") == admin_digest, "Repeated seed hardening changed rotated/custom rows"
assert query("SELECT md5(string_agg(row_to_json(b)::text,'|' ORDER BY id)) FROM bookings b") == booking_digest, "Seed hardening changed booking data"
assert query("SELECT string_agg(id::text || ':' || status, ',' ORDER BY id) FROM admins WHERE id IN (1,2,3,9900201)") == "1:active,2:active,3:active,9900201:active"
print("PASS all 3 exact seed accounts disabled; rerun preserves changed username/email/hash, custom identity and bookings", flush=True)
query("""
INSERT INTO customers(id,full_name,email,phone,password_hash) VALUES
(9000001,'CI Guest A','ci-a@example.invalid','0900000001','test-fixture-not-a-login'),
(9000002,'CI Guest B','ci-b@example.invalid','0900000002','test-fixture-not-a-login');
INSERT INTO properties(id,code,name,slug) VALUES (9000001,'CI-P','CI property','ci-property');
INSERT INTO units(id,property_id,code,name,slug,base_price,cleaning_fee,max_guests) VALUES
(9000001,9000001,'CI-U1','CI room 1','ci-room-1',100000,20000,2),
(9000002,9000001,'CI-U2','CI room 2','ci-room-2',100000,20000,2);
INSERT INTO promotions(id,code,name,discount_type,discount_value,valid_from,valid_until,usage_limit)
VALUES(9000001,'CI-ONE','CI one use','fixed_amount',10000,current_date-1,current_date+60,1);
""")
for role in ("anon", "authenticated"):
    assert query(f"SET ROLE {role}; SELECT count(*) FROM public.customers WHERE id=9000001;") == "0"
    query(f"SET ROLE {role}; " + rpc(9000001, 9000001, 10, 12), "42501")
print("PASS RLS and direct RPC denial", flush=True)

# Start both independent DB sessions at the same time.
barrier = threading.Barrier(2)
def compete(customer, unit, offset, promo=None):
    barrier.wait(timeout=5)
    result = subprocess.run(PSQL + ["-c", "SET ROLE service_role; " + rpc(customer, unit, offset, offset+2, promo)], text=True, capture_output=True, timeout=30)
    return ("ok", json.loads(result.stdout.strip())) if result.returncode == 0 else ("error", result.stderr)

with ThreadPoolExecutor(max_workers=2) as pool:
    f1 = pool.submit(compete, 9000001, 9000001, 10)
    f2 = pool.submit(compete, 9000002, 9000001, 10)
    outcomes = [f1.result(), f2.result()]
assert sum(kind == "ok" for kind, _ in outcomes) == 1, outcomes
assert any(kind == "error" and "YB004" in payload for kind, payload in outcomes), outcomes
booking = next(payload for kind, payload in outcomes if kind == "ok")
assert booking["total_amount"] == 220000 and booking["number_of_nights"] == 2, booking
assert query(f"SELECT count(*) || ':' || sum(nightly_rate) FROM booking_nights WHERE booking_id={int(booking['id'])}") == "2:200000"
print("PASS concurrent same-unit booking, server pricing and nightly snapshot", flush=True)

# Retry cannot create another overlapping booking. End date is exclusive.
query("SET ROLE service_role; " + rpc(9000001, 9000001, 10, 12), "YB004")
adjacent = json.loads(query("SET ROLE service_role; " + rpc(9000001, 9000001, 12, 13)))
assert adjacent["total_amount"] == 120000
query("SET ROLE service_role; " + rpc(9000001, 9000001, 15, 15), "YB002")
query("SET ROLE service_role; " + rpc(9000001, 9000001, 15, 16, adults=3), "YB003")
query("UPDATE bookings SET status='cancelled' WHERE id=" + str(int(booking["id"])))
replacement = json.loads(query("SET ROLE service_role; " + rpc(9000001, 9000001, 10, 12)))
assert replacement["id"] != booking["id"]
query(f"INSERT INTO availability_blocks(unit_id,start_date,end_date) VALUES(9000001,'{date(16)}','{date(18)}')")
query("SET ROLE service_role; " + rpc(9000001, 9000001, 16, 17), "YB005")
print("PASS replay conflict, adjacent stay, cancellation, invalid date, capacity and block", flush=True)

# Hold the first promotion transaction open after creating the booking. A second unit
# must wait for the shared promotion row rather than accept the same last quota.
first = subprocess.Popen(PSQL, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, bufsize=1)
try:
    first.stdin.write("BEGIN; SET ROLE service_role;\n" + rpc(9000001,9000001,20,22,"CI-ONE") + "\n\\echo FIRST_BOOKED\n")
    first.stdin.flush()
    marker = first.stdout.readline().strip()
    assert marker.startswith("{"), marker
    assert json.loads(marker)["discount_amount"] == 10000
    assert first.stdout.readline().strip() == "FIRST_BOOKED"
    barrier = threading.Barrier(1)
    with ThreadPoolExecutor(max_workers=1) as pool:
        second = pool.submit(compete,9000002,9000002,20,"CI-ONE")
        # Wait until the second transaction has actually attempted the RPC.
        import time
        deadline = time.monotonic() + 5
        while not second.done() and time.monotonic() < deadline:
            blocked = query("SELECT count(*) FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%create_booking_atomic(9000002%'")
            if blocked != "0":
                break
            time.sleep(0.05)
        first.stdin.write("COMMIT;\n\\q\n")
        first.stdin.flush()
        kind, payload = second.result(timeout=30)
    assert kind == "error" and "YB007" in payload, (kind,payload)
finally:
    if first.poll() is None:
        first.terminate()
    first.communicate(timeout=10)
assert query("SELECT count(*) FROM promotion_usages WHERE promotion_id=9000001") == "1"
print("PASS one promotion use across two distinct units", flush=True)

# Regression: PostgreSQL lpad(text,4,'0') truncates five-digit sequences.
query("SELECT setval('public.booking_reference_seq',9999,true)")
ref1 = json.loads(query("SET ROLE service_role; " + rpc(9000001,9000001,30,31)))["booking_reference"]
ref2 = json.loads(query("SET ROLE service_role; " + rpc(9000002,9000002,30,31)))["booking_reference"]
assert ref1.endswith("10000") and ref2.endswith("10001") and ref1 != ref2, (ref1,ref2)
print("PASS five-digit reference sequence; all PostgreSQL integration checks passed", flush=True)


def quoted(value):
    return "NULL" if value is None else "'" + str(value).replace("'", "''") + "'"


def retry_rpc(customer, unit, start, end, key, *, adults=2, children=0, notes=None, promo=None):
    return (f"SELECT public.create_booking_idempotent({customer}::bigint,{unit}::bigint,"
            f"'{date(start)}'::date,'{date(end)}'::date,{quoted(key)}::uuid,"
            f"{adults}::smallint,{children}::smallint,{quoted(notes)},{quoted(promo)});")


key = "8f2c7672-e780-46bb-a686-4265f8f2a38f"
for role in ("anon", "authenticated"):
    query(f"SET ROLE {role}; " + retry_rpc(9000001,9000001,40,42,key), "42501")
    query(f"SET ROLE {role}; SELECT * FROM public.booking_requests", "42501")
query("SET ROLE service_role; SELECT * FROM public.booking_requests", "42501")
assert query("SELECT relrowsecurity FROM pg_class WHERE oid='public.booking_requests'::regclass") == "t"
print("PASS private retry receipts and denied direct anonymous/authenticated RPC access", flush=True)

# Observe the second independent session waiting for the first uncommitted
# receipt. Both callers receive the exact same committed booking, not a conflict.
first = subprocess.Popen(PSQL, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                         text=True, bufsize=1)
try:
    first.stdin.write("BEGIN; SET ROLE service_role;\n" + retry_rpc(9000001,9000001,40,42,key)
                      + "\n\\echo RECEIPT_CREATED\n")
    first.stdin.flush()
    receipt = json.loads(first.stdout.readline().strip())
    assert first.stdout.readline().strip() == "RECEIPT_CREATED"
    with ThreadPoolExecutor(max_workers=1) as pool:
        second = pool.submit(query, "SET ROLE service_role; " + retry_rpc(9000001,9000001,40,42,key))
        import time
        deadline = time.monotonic() + 5
        blocked = False
        while not second.done() and time.monotonic() < deadline:
            blocked = query("SELECT count(*) FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%create_booking_idempotent(9000001%'") != "0"
            if blocked:
                break
            time.sleep(0.05)
        first.stdin.write("COMMIT;\n\\q\n")
        first.stdin.flush()
        replay = json.loads(second.result(timeout=30))
    assert blocked, "No actual retry lock contention observed"
    assert replay == receipt, (receipt,replay)
finally:
    if first.poll() is None:
        first.terminate()
    first.communicate(timeout=10)
assert query(f"SELECT count(*) FROM bookings WHERE unit_id=9000001 AND check_in='{date(40)}'") == "1"
assert query("SELECT count(*) FROM booking_requests") == "1"
assert query(f"SELECT count(*) FROM booking_nights WHERE booking_id={receipt['id']}") == "2"
print("PASS observed same-key lock contention: two accepted responses, one booking and one receipt", flush=True)

# The key binds all booking-affecting input, excluding untrusted client totals.
for changed in (
    retry_rpc(9000001,9000002,40,42,key),
    retry_rpc(9000001,9000001,41,42,key),
    retry_rpc(9000001,9000001,40,43,key),
    retry_rpc(9000001,9000001,40,42,key,adults=1),
    retry_rpc(9000001,9000001,40,42,key,children=1),
    retry_rpc(9000001,9000001,40,42,key,notes="changed"),
    retry_rpc(9000001,9000001,40,42,key,promo="CI-ONE"),
):
    query("SET ROLE service_role; " + changed, "YB009")
assert query("SELECT count(*) FROM booking_requests") == "1"
other = json.loads(query("SET ROLE service_role; " + retry_rpc(9000002,9000002,40,42,key)))
assert other['id'] != receipt['id'] and other['customer_id'] == 9000002
print("PASS payload mismatch rejected and identical keys isolated by customer", flush=True)

# Replay is an immutable acceptance receipt even if price and live status change.
query("UPDATE units SET base_price=999999 WHERE id=9000001")
query(f"UPDATE bookings SET status='cancelled' WHERE id={receipt['id']}")
assert json.loads(query("SET ROLE service_role; " + retry_rpc(9000001,9000001,40,42,key))) == receipt
assert query(f"SELECT status || ':' || total_amount FROM bookings WHERE id={receipt['id']}") == "cancelled:220000"
query("UPDATE customers SET status='blocked' WHERE id=9000001")
query("SET ROLE service_role; " + retry_rpc(9000001,9000001,40,42,key), "YB008")
query("UPDATE customers SET status='active' WHERE id=9000001; UPDATE units SET base_price=100000 WHERE id=9000001")
print("PASS price/cancellation do not recreate a booking; inactive customer replay denied", flush=True)

# Invalid/failed/rolled-back attempts leave no receipt and do not consume a key.
failed_key = "b6f8dc5d-55a5-4d13-b4c7-678b4a7230bb"
query("SET ROLE service_role; " + retry_rpc(9000001,9000001,50,50,failed_key), "YB002")
query("SET ROLE service_role; " + retry_rpc(9000001,9000001,50,51,None), "YB010")
query("SET ROLE service_role; " + retry_rpc(9000001,9000001,50,51,"00000000-0000-0000-0000-000000000000"), "YB010")
query("BEGIN; SET ROLE service_role; " + retry_rpc(9000001,9000001,50,51,failed_key) + " ROLLBACK;")
assert query("SELECT count(*) FROM booking_requests WHERE idempotency_key='" + failed_key + "'") == "0"
after_rollback = json.loads(query("SET ROLE service_role; " + retry_rpc(9000001,9000001,50,51,failed_key)))
assert after_rollback['number_of_nights'] == 1
assert query("SELECT count(*) FROM booking_requests WHERE idempotency_key='" + failed_key + "'") == "1"
print("PASS failed/rolled-back attempts leave no receipt; valid retry succeeds atomically", flush=True)

# Both trusted RPC entry points enforce the same bound before per-night SQL.
query("SET ROLE service_role; " + rpc(9000001,9000001,100,191), "YB002")
query("SET ROLE service_role; " + rpc(9000001,9000001,100,101).replace(date(101), "9999-12-31"), "YB002")
limit_key = "6f2c7672-e780-46bb-a686-4265f8f2a38f"
query("SET ROLE service_role; " + retry_rpc(9000001,9000002,100,191,limit_key), "YB002")
query("SET ROLE service_role; " + retry_rpc(9000001,9000002,100,101,limit_key).replace(date(101), "9999-12-31"), "YB002")
assert query("SELECT count(*) FROM booking_requests WHERE idempotency_key='" + limit_key + "'") == "0"
long_booking = json.loads(query("SET ROLE service_role; " + rpc(9000001,9000001,100,190)))
long_retry = json.loads(query("SET ROLE service_role; " + retry_rpc(9000001,9000002,100,190,limit_key)))
for allowed in (long_booking,long_retry):
    assert allowed['number_of_nights'] == len(allowed['nights']) == 90
    assert allowed['subtotal'] == 9000000 and allowed['total_amount'] == 9020000
    assert query(f"SELECT count(*) FROM booking_nights WHERE booking_id={allowed['id']}") == "90"
print("PASS 90-night boundary with complete price snapshots; 91-night/huge direct and keyed RPC rejected", flush=True)

query(f"""
INSERT INTO rate_rules(id,unit_id,name,start_date,end_date,day_of_week,price,priority,updated_at) VALUES
(9900101,9000001,'CI seasonal at equal priority','{date(600)}','{date(601)}',NULL,310000,50,'2026-08-22T01:00:00+07:00'),
(9900102,9000001,'CI weekday at equal priority',NULL,NULL,extract(dow from date '{date(600)}')::smallint+1,170000,50,'2026-08-21T19:00:00Z');
""")
parity_booking = json.loads(query("SET ROLE service_role; " + rpc(9000001,9000001,600,601)))
assert parity_booking['total_amount'] == 190000 and parity_booking['nights'][0]['rate_rule_id'] == 9900102
print("PASS PostgreSQL equal-priority weekday precedence fixture used by PHP quote parity tests", flush=True)
