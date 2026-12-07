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
query("CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;")
for migration in sorted(MIGRATIONS.glob("[0-9][0-9][0-9]_*.sql")):
    result = subprocess.run(PSQL + ["-f", str(migration)], text=True, capture_output=True, timeout=60)
    assert result.returncode == 0, f"{migration.name}: {result.stderr}"
    print("Applied", migration.name, flush=True)
query("GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO anon,authenticated,service_role; GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;")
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
