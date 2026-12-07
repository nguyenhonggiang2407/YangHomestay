#!/usr/bin/env python3
"""Exercise YangHomestay's booking migrations on a fresh, networkless local container."""

from pathlib import Path
import re
import subprocess
import time
import uuid


ROOT = Path(__file__).resolve().parents[2]
MIGRATIONS = ROOT / "database" / "supabase"
DOCKER = ["docker", "--host", "unix:///var/run/docker.sock"]
DB = "yanghomestay_test"
A = "yanghomestay_booking_race_a"
B = "yanghomestay_booking_race_b"


def run(args, *, input_data=None, timeout=30):
    return subprocess.run(
        DOCKER + args,
        input=input_data,
        text=True,
        capture_output=True,
        timeout=timeout,
        check=False,
    )


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def sql_command(name, app="yanghomestay_test"):
    return [
        "exec", "-i", "-e", f"PGAPPNAME={app}", name,
        "psql", "-XqwAt", "-U", "postgres", "-d", DB,
        "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose",
    ]


def sql(name, statement, app="yanghomestay_test", expected_state=None):
    result = run(sql_command(name, app), input_data=statement)
    if expected_state is not None:
        require(
            result.returncode != 0 and re.search(r"\b" + expected_state + r"\b", result.stderr),
            f"Expected SQLSTATE {expected_state}; got {result.returncode}: {result.stderr.strip()}",
        )
        return None
    require(result.returncode == 0, result.stderr.strip())
    return result.stdout.strip()


def ready(name):
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        # TCP loopback excludes the entrypoint's temporary socket-only server.
        # Actual test connections use the socket inside the container.
        probe = run(["exec", name, "pg_isready", "-h", "127.0.0.1", "-U", "postgres", "-d", DB], timeout=8)
        if probe.returncode == 0:
            require(sql(name, "SELECT current_database();") == DB, "Unexpected database")
            return
        time.sleep(1)
    raise RuntimeError("Disposable PostgreSQL did not become ready")


def call(customer, start_offset, end_offset, adults=2):
    return (
        "SELECT public.create_booking_atomic("
        f"{customer}::bigint, 301::bigint, current_date + {start_offset}, "
        f"current_date + {end_offset}, {adults}::smallint, 0::smallint, NULL, NULL);"
    )


def run_race(name):
    # A first writes inside a transaction and keeps its advisory lock until the
    # database confirms B is waiting on an advisory lock. No timing guess is
    # used to make requests overlap.
    holder_sql = f"""
BEGIN;
SET LOCAL ROLE service_role;
{call(101, 30, 32)}
RESET ROLE;
DO $waiter$
DECLARE
    until_at timestamptz := clock_timestamp() + interval '15 seconds';
BEGIN
    LOOP
        PERFORM pg_stat_clear_snapshot();
        EXIT WHEN EXISTS (
            SELECT FROM pg_stat_activity
            WHERE application_name = '{B}' AND wait_event_type = 'Lock'
              AND wait_event = 'advisory'
        );
        IF clock_timestamp() > until_at THEN
            RAISE EXCEPTION 'Second connection did not wait on advisory lock';
        END IF;
        PERFORM pg_sleep(0.05);
    END LOOP;
END
$waiter$;
COMMIT;
"""
    with subprocess.Popen(
        DOCKER + sql_command(name, A),
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    ) as holder:
        holder.stdin.write(holder_sql)
        holder.stdin.close()
        holder.stdin = None
        try:
            deadline = time.monotonic() + 10
            while time.monotonic() < deadline:
                require(holder.poll() is None, "First transaction exited before the race")
                holding = sql(name, f"""
SELECT EXISTS (
    SELECT FROM pg_stat_activity
    WHERE application_name = '{A}' AND wait_event = 'PgSleep'
);
""")
                if holding == "t":
                    break
                time.sleep(0.05)
            else:
                raise RuntimeError("First transaction did not reach its lock check")

            sql(name, "SET ROLE service_role;\n" + call(102, 30, 32), B, expected_state="YB004")
            stdout, stderr = holder.communicate(timeout=20)
            require(holder.returncode == 0 and '"status": "pending"' in stdout, stderr.strip())
        finally:
            if holder.poll() is None:
                holder.kill()
                holder.communicate(timeout=5)


def run_checks(name):
    sql(name, """
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
""")
    # Schema, read functions, real RPC, and Supabase-style grants. Do not
    # import production/seed rows or migrate a pre-existing database.
    for file in (
        "001_schema.sql", "003_indexes.sql", "004_rls.sql", "005_functions.sql",
        "006_booking_rpc.sql", "007_search_support.sql", "009_security_hardening.sql",
    ):
        sql(name, (MIGRATIONS / file).read_text(encoding="utf-8"))
    sql(name, """
INSERT INTO public.customers (id, full_name, email, phone, password_hash) VALUES
    (101, 'Fixture A', 'fixture-a@example.invalid', '0000000000', 'not-a-login-hash'),
    (102, 'Fixture B', 'fixture-b@example.invalid', '0000000000', 'not-a-login-hash');
INSERT INTO public.properties (id, code, name, slug)
    VALUES (201, 'FIXTURE', 'Fixture Property', 'fixture-property');
INSERT INTO public.units (id, property_id, code, name, slug, base_price, cleaning_fee)
    VALUES (301, 201, 'FIXTURE-1', 'Fixture Unit', 'fixture-unit', 100000, 10000);
INSERT INTO public.rate_rules (unit_id, name, start_date, end_date, price, priority)
    VALUES (301, 'First night', current_date + 30, current_date + 31, 120000, 10);
""")
    grants = sql(name, """
SELECT has_function_privilege('anon', rpc, 'EXECUTE'),
       has_function_privilege('authenticated', rpc, 'EXECUTE'),
       has_function_privilege('service_role', rpc, 'EXECUTE')
FROM (VALUES ('public.create_booking_atomic(bigint,bigint,date,date,smallint,smallint,text,text)'::regprocedure)) f(rpc);
SELECT bool_and(relrowsecurity) FROM pg_class
WHERE oid IN ('public.bookings'::regclass, 'public.booking_nights'::regclass, 'public.customers'::regclass);
""")
    require(grants == "f|f|t\nt", "RPC grants or RLS are incorrect")
    print("PASS: booking RPC execution grants and RLS")
    sql(name, "SET ROLE service_role;\n" + call(101, -1, 2), expected_state="YB002")
    sql(name, "SET ROLE service_role;\n" + call(101, 30, 32, adults=3), expected_state="YB003")
    print("PASS: past dates and excess guests rejected")
    run_race(name)
    require(sql(name, "SELECT concat_ws(',', count(*), min(customer_id)) FROM public.bookings;") == "1,101",
            "Expected only the first booking")
    print("PASS: independent database sessions overlap: one success, one YB004")
    require(sql(name, """
SELECT concat_ws(',', b.subtotal, b.cleaning_fee, b.total_amount, count(n.booking_id),
    sum(n.nightly_rate), string_agg(n.nightly_rate::text, ',' ORDER BY n.stay_date))
FROM public.bookings b JOIN public.booking_nights n ON n.booking_id = b.id
GROUP BY b.id;
SELECT concat_ws(',', count(*), sum(amount)) FROM public.booking_price_items;
""") == "220000,10000,230000,2,220000,120000,100000\n2,230000", "Price snapshots/items do not match")
    print("PASS: authoritative nightly pricing and persisted breakdown")
    sql(name, "SET ROLE service_role;\n" + call(102, 32, 34))
    require(sql(name, "SELECT count(*) FROM public.bookings;") == "2", "Adjacent stay did not persist")
    print("PASS: checkout boundary permits an adjacent booking")


def main():
    name = "yanghomestay-pg-test-" + uuid.uuid4().hex
    started = False
    try:
        result = run([
            "run", "--detach", "--rm", "--network", "none", "--name", name,
            "--label", "io.yanghomestay.disposable-postgres-test=true",
            "--env", f"POSTGRES_DB={DB}",
            "--env", "POSTGRES_HOST_AUTH_METHOD=trust",
            "postgres:17",
        ], timeout=120)
        require(result.returncode == 0, result.stderr.strip())
        started = True
        ready(name)
        run_checks(name)
    finally:
        # Only remove this invocation's uniquely named disposable container.
        if started:
            run(["rm", "-f", "-v", name], timeout=15)


if __name__ == "__main__":
    main()
