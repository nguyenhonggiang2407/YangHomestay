#!/usr/bin/env python3
"""Run the real PHP customer API against disposable PostgREST and PostgreSQL."""

import base64
from contextlib import ExitStack
from datetime import date, datetime, timedelta
import hashlib
import hmac
import http.client
from http.cookiejar import CookieJar
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import ssl
import subprocess
import tempfile
from threading import Thread
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import HTTPCookieProcessor, ProxyHandler, Request, build_opener
from zoneinfo import ZoneInfo


ROOT = Path(__file__).resolve().parents[2]
DOCKER = ["docker", "--host", "unix:///var/run/docker.sock"]
DB = "yh_php_smoke"
MIGRATIONS = [
    "001_schema.sql", "003_indexes.sql", "004_rls.sql", "005_functions.sql",
    "006_booking_rpc.sql", "007_search_support.sql", "009_security_hardening.sql",
    "014_booking_concurrency_hardening.sql",
    "015_booking_idempotency.sql",
    "016_booking_stay_limit.sql",
    "017_disable_shared_seed_accounts.sql",
]
PASS = "Smoke fixture 7! no external account"
DATA_API_REQUESTS = []  # Local fixture instrumentation: paths only, never headers or keys.


def seed_admin_fixture(sql):
    """Synthetic seed identities plus rotated/custom credentials; disposable DB only."""
    rotated_hash = invoke(["php", "-r", "echo password_hash($argv[1], PASSWORD_BCRYPT);", PASS]).stdout
    require(rotated_hash.startswith("$2y$"), "Could not hash isolated admin fixture password")
    sql("""
INSERT INTO public.admins(id,username,email,password_hash,full_name,role,status) VALUES
(1,'admin','admin@yanghomestay.com','$2y$10$QfOumZHM5rSTdRpaya1cgO4ikV4NICu9G/G5TcVSt62q81VLZ.TIG','Seed admin fixture','super_admin','active'),
(3,'staff','staff@yanghomestay.com','$2y$10$q6Fw8/ErZC16grgrrvI9au/mCQEb/Pksw8o.mqr6mfWqpZN9fbgme','Seed staff fixture','staff','active');
""")
    sql(f"""
INSERT INTO public.admins(id,username,email,password_hash,full_name,role,status) VALUES
(2,'manager','manager@yanghomestay.com','{rotated_hash}','Rotated manager fixture','manager','active'),
(4,'fixture-owner','owner@example.invalid','{rotated_hash}','Custom owner fixture','super_admin','active');
SELECT setval(pg_get_serial_sequence('public.admins','id'),4,true);
""")


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def invoke(args, *, data=None, checked=True, timeout=35):
    return subprocess.run(args, input=data, text=True, capture_output=True,
                          timeout=timeout, check=checked)


def docker(*args, **kwargs):
    return invoke([*DOCKER, *args], **kwargs)


def wait_for(predicate, context, seconds=45):
    until = time.monotonic() + seconds
    while time.monotonic() < until:
        if predicate():
            return
        time.sleep(0.25)
    raise RuntimeError(context)


def sign_service_token(key):
    def encoded(value):
        return base64.urlsafe_b64encode(json.dumps(value, separators=(",", ":")).encode()).rstrip(b"=")
    unsigned = b".".join([
        encoded({"alg": "HS256", "typ": "JWT"}),
        encoded({"role": "service_role", "exp": int(time.time()) + 600}),
    ])
    signature = base64.urlsafe_b64encode(hmac.new(key.encode(), unsigned, hashlib.sha256).digest()).rstrip(b"=")
    return b".".join([unsigned, signature]).decode()


def database(stack, prefix):
    network, db, api = (f"{prefix}-{suffix}" for suffix in ("net", "db", "api"))
    db_password, relay_password, signing_key = (secrets.token_hex(32) for _ in range(3))
    docker("network", "create", network)
    stack.callback(docker, "network", "rm", network, checked=False)
    docker("run", "-d", "--rm", "--network", network, "--name", db,
           "-e", f"POSTGRES_DB={DB}", "-e", f"POSTGRES_PASSWORD={db_password}",
           "postgres:17", timeout=150)
    stack.callback(docker, "rm", "-f", "-v", db, checked=False)
    wait_for(lambda: docker("exec", db, "pg_isready", "-h", "127.0.0.1", "-U", "postgres",
                            "-d", DB, checked=False).returncode == 0, "Fixture PostgreSQL did not start")

    def sql(statement):
        return docker("exec", "-i", db, "psql", "-XqwAt", "-v", "ON_ERROR_STOP=1",
                      "-U", "postgres", "-d", DB, data=statement).stdout.strip()

    sql(f"""
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE ROLE yh_authenticator NOINHERIT LOGIN PASSWORD '{relay_password}';
GRANT anon, service_role TO yh_authenticator;
""")
    for filename in MIGRATIONS:
        if filename == "017_disable_shared_seed_accounts.sql":
            seed_admin_fixture(sql)
        sql((ROOT / "database" / "supabase" / filename).read_text(encoding="utf-8"))
    password_hash = invoke(["php", "-r", "echo password_hash($argv[1], PASSWORD_BCRYPT);", PASS]).stdout
    require(password_hash.startswith("$2y$"), "Could not generate the disposable PHP password hash")
    sql(f"""
GRANT USAGE ON SCHEMA public TO anon, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;
REVOKE ALL ON public.booking_requests FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;
INSERT INTO public.customers (id,full_name,email,phone,password_hash) VALUES
    (101,'Smoke A','fixture-a@example.invalid','0000000000','{password_hash}'),
    (102,'Smoke B','fixture-b@example.invalid','0000000000','{password_hash}');
INSERT INTO public.properties (id,code,name,slug)
    VALUES (201,'SMOKE','Smoke Property','smoke-property');
INSERT INTO public.units (id,property_id,code,name,slug,base_price,cleaning_fee)
    VALUES (301,201,'SMOKE-1','Smoke Unit','smoke-unit',100000,10000);
INSERT INTO public.rate_rules (unit_id,name,start_date,end_date,price,priority)
    VALUES (301,'First night',date(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')+30,
            date(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')+31,120000,10);
""")
    docker("run", "-d", "--rm", "--network", network, "--name", api,
           "-p", "127.0.0.1::3000",
           "-e", f"PGRST_DB_URI=postgres://yh_authenticator:{relay_password}@{db}:5432/{DB}",
           "-e", "PGRST_DB_SCHEMAS=public", "-e", "PGRST_DB_ANON_ROLE=anon",
           "-e", f"PGRST_JWT_SECRET={signing_key}", "postgrest/postgrest:v16.7", timeout=150)
    stack.callback(docker, "rm", "-f", "-v", api, checked=False)
    endpoint = docker("port", api, "3000/tcp").stdout.strip()
    require(endpoint.startswith("127.0.0.1:"), "PostgREST is not bound exclusively to loopback")
    port = int(endpoint.removeprefix("127.0.0.1:"))
    token = sign_service_token(signing_key)

    def data_api_ready():
        try:
            request = Request(f"http://127.0.0.1:{port}/units?select=id", headers={"Authorization": f"Bearer {token}"})
            with build_opener(ProxyHandler({})).open(request, timeout=2) as response:
                return json.load(response) == [{"id": 301}]
        except (OSError, ValueError):
            return False

    wait_for(data_api_ready, "Disposable PostgREST did not return the fixture through its service role")
    return port, token, sql


def tls_gateway(stack, directory, port):
    cert, key = directory / "localhost.pem", directory / "localhost-key.pem"
    invoke(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
            "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1",
            "-keyout", str(key), "-out", str(cert)])

    class Gateway(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def forward(self):
            if not self.path.startswith("/rest/v1/"):
                self.send_error(404)
                return
            DATA_API_REQUESTS.append(self.path.split("?", 1)[0])
            size = int(self.headers.get("Content-Length", "0"))
            data = self.rfile.read(size) if size else None
            headers = {k: v for k, v in self.headers.items()
                       if k.lower() not in {"host", "connection", "accept-encoding", "transfer-encoding"}}
            connection = http.client.HTTPConnection("127.0.0.1", port, timeout=8)
            try:
                connection.request(self.command, self.path.removeprefix("/rest/v1"), data, headers)
                result = connection.getresponse()
                payload = result.read()
                self.send_response(result.status)
                for k, v in result.getheaders():
                    if k.lower() not in {"content-length", "transfer-encoding", "connection", "date", "server"}:
                        self.send_header(k, v)
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                if self.command != "HEAD":
                    self.wfile.write(payload)
            finally:
                connection.close()

        do_GET = do_HEAD = do_POST = do_PATCH = do_DELETE = forward

    server = ThreadingHTTPServer(("127.0.0.1", 0), Gateway)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(cert, key)
    server.socket = context.wrap_socket(server.socket, server_side=True)
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    stack.callback(server.server_close)
    stack.callback(thread.join, timeout=3)
    stack.callback(server.shutdown)
    return server.server_port, cert


def php_server(stack, directory, gateway, cert, token):
    app, sessions = directory / "app", directory / "sessions"
    app.mkdir()
    sessions.mkdir()
    backend = app / "backend"
    backend.mkdir()
    # Allowlist app source, never copy real local configuration, fixtures, or data.
    for name in ("bootstrap.php", "customer-api.php", "api.php"):
        shutil.copyfile(ROOT / "backend" / name, backend / name)
    for folder in ("lib", "services"):
        (backend / folder).mkdir()
        for file in (ROOT / "backend" / folder).glob("*.php"):
            shutil.copyfile(file, backend / folder / file.name)
    for folder in ("customer", "assets"):
        shutil.copytree(ROOT / folder, app / folder, ignore=shutil.ignore_patterns("tests", ".*"))
    (backend / "config.supabase.local.php").write_text(
        "<?php return ['url' => 'https://127.0.0.1:" + str(gateway)
        + "', 'secret_key' => '" + token + "', 'environment' => 'isolated-test'];\n",
        encoding="utf-8",
    )
    with socket.socket() as reserve:
        reserve.bind(("127.0.0.1", 0))
        port = reserve.getsockname()[1]
    log = stack.enter_context((directory / "php.log").open("w+", encoding="utf-8"))
    # Do not inherit application configuration or proxy variables.
    env = {key: os.environ[key] for key in ("PATH", "HOME", "SYSTEMROOT", "TEMP", "TMP") if key in os.environ}
    env.update({"NO_PROXY": "127.0.0.1", "no_proxy": "127.0.0.1"})
    server = subprocess.Popen(
        ["php", "-d", f"curl.cainfo={cert}", "-d", f"session.save_path={sessions}",
         "-S", f"127.0.0.1:{port}", "-t", str(app)], env=env, stdout=log, stderr=log,
    )

    def stop():
        if server.poll() is None:
            server.terminate()
            try:
                server.wait(timeout=5)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait(timeout=5)

    stack.callback(stop)
    url = f"http://127.0.0.1:{port}/backend/customer-api.php"

    def serving():
        require(server.poll() is None, "PHP fixture server exited")
        try:
            with build_opener(ProxyHandler({})).open(url + "?action=get-csrf", timeout=2) as response:
                return response.status == 200
        except URLError:
            return False

    wait_for(serving, "PHP fixture server did not become ready")
    return url


class BrowserSession:
    def __init__(self, base):
        self.base = base
        self.cookies = CookieJar()
        self.client = build_opener(ProxyHandler({}), HTTPCookieProcessor(self.cookies))

    def request(self, action, status, *, query=None, data=None, csrf=None, method=None):
        params = urlencode({"action": action, **(query or {})})
        headers = {"Accept": "application/json"}
        if data is not None:
            headers["Content-Type"] = "application/json"
        if csrf is not None:
            headers["X-CSRF-Token"] = csrf
        request = Request(self.base + "?" + params,
                          data=json.dumps(data).encode() if data is not None else None,
                          headers=headers, method=method)
        try:
            response = self.client.open(request, timeout=20)
        except HTTPError as error:
            response = error
        with response:
            payload = json.load(response)
            require(response.code == status, f"{action}: expected {status}, received {response.code}: {payload.get('message')}")
            require(payload.get("success") is (status < 400), f"{action}: unexpected success flag")
            return payload

    def csrf(self):
        return self.request("get-csrf", 200)["data"]["token"]

    def login(self, email):
        token = self.csrf()
        session_before = tuple(cookie.value for cookie in self.cookies)
        self.request("login", 200, data={"email": email, "password": PASS}, csrf=token)
        require(tuple(cookie.value for cookie in self.cookies) != session_before, "PHP session ID was not rotated")


def exercise(url, sql):
    a, b = BrowserSession(url), BrowserSession(url)
    check_in = datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).date() + timedelta(days=30)
    check_out: date = check_in + timedelta(days=2)
    payload = {"unit_id": 301, "check_in": check_in.isoformat(), "check_out": check_out.isoformat(), "adults": 2,
               "idempotency_key": "b33823fb-4f86-48f7-a6cf-99d916994e80"}
    a.request("login", 419, data={"email": "fixture-a@example.invalid", "password": PASS})
    a.request("create-booking", 401, data=payload, csrf=a.csrf())
    a.login("fixture-a@example.invalid")
    b.login("fixture-b@example.invalid")
    require(a.request("check-auth", 200).get("authenticated") is True, "PHP login session not active")
    print("PASS: missing CSRF and guest booking rejected; real PHP sessions rotate at login")

    for action in ("update-profile", "change-password", "create-booking", "cancel-booking",
                   "add-favorite", "remove-favorite", "create-review", "logout"):
        a.request(action, 405, data={"id": 1}, method="GET")
    a.request("booking-detail", 405, data={"id": 1}, csrf=a.csrf())
    print("PASS: authenticated GET bodies cannot dispatch mutations or bypass CSRF")

    calls_before = len(DATA_API_REQUESTS)
    for end in ((check_in + timedelta(days=91)).isoformat(), "9999-12-31"):
        a.request("booking-quote", 422, query={"unit_id": 301, "check_in": payload["check_in"], "check_out": end})
    require(len(DATA_API_REQUESTS) == calls_before, "Oversized public quote contacted the Data API before rejecting")
    quote90 = a.request("booking-quote", 200, query={
        "unit_id": 301, "check_in": payload["check_in"],
        "check_out": (check_in + timedelta(days=90)).isoformat(), "guests": 2,
    })["data"]
    require(quote90["number_of_nights"] == len(quote90["nights"]) == 90, "90-night quote boundary failed")
    print("PASS: 90-night quote accepted; 91-night and huge quote rejected before any Data API request")

    quote = a.request("booking-quote", 200, query={
        "unit_id": 301, "check_in": payload["check_in"], "check_out": payload["check_out"], "guests": 2,
    })["data"]
    a.request("create-booking", 419, data=payload)
    booked = a.request("create-booking", 201, data={**payload, "total_amount": 1}, csrf=a.csrf())["data"]
    require(booked["total_amount"] == quote["total_amount"] == 230000, "Unauthoritative price")
    require([n["nightly_rate"] for n in booked["nights"]] == [120000, 100000], "Unexpected price per night")
    booking_id = booked["id"]
    require(sql("SELECT count(*), min(total_amount) FROM public.bookings;") == "1|230000", "Booking not persisted as expected")
    print("PASS: PHP quote and booking agree; client amount ignored and price persists in PostgreSQL")

    for invalid_key in (None, "", 42, [], "bad", "00000000-0000-0000-0000-000000000000"):
        a.request("create-booking", 422, data={**payload, "idempotency_key": invalid_key}, csrf=a.csrf())
    for changed in ({"unit_id": 302}, {"adults": 1}, {"children": 1},
                    {"special_requests": "Different request"}, {"promotion_code": "OTHER"},
                    {"check_out": (check_out + timedelta(days=1)).isoformat()}):
        a.request("create-booking", 409, data={**payload, **changed}, csrf=a.csrf())
    sql("UPDATE public.units SET base_price=999999 WHERE id=301;")
    replayed = a.request("create-booking", 201, data={**payload, "total_amount": 99}, csrf=a.csrf())["data"]
    require(replayed == booked, "Retry did not preserve original price/booking snapshot")
    require(sql("SELECT count(*) FROM public.bookings;") == "1", "Retry created another booking")
    sql("UPDATE public.units SET base_price=100000 WHERE id=301;")
    print("PASS: same-key HTTP retry replays one receipt; invalid keys/payload changes rejected")

    b.request("booking-detail", 404, query={"id": booking_id})
    b.request("cancel-booking", 404, data={"id": booking_id}, csrf=b.csrf())
    b.request("create-booking", 409, data=payload, csrf=b.csrf())
    print("PASS: second account cannot read/cancel the booking; overlapping booking conflicts")
    a.request("cancel-booking", 200, data={"id": booking_id, "reason": "Disposable fixture"}, csrf=a.csrf())
    require(a.request("booking-detail", 200, query={"id": booking_id})["data"]["status"] == "cancelled",
            "Cancellation not reflected in booking detail")
    require(a.request("create-booking", 201, data=payload, csrf=a.csrf())["data"] == booked,
            "Retry after cancellation recreated the booking")
    b.request("create-booking", 201, data=payload, csrf=b.csrf())
    require(sql("SELECT string_agg(status, ',' ORDER BY id) FROM public.bookings;") == "cancelled,pending",
            "Cancellation did not free availability")
    print("PASS: owner can cancel and the freed dates can be booked again")
    require(sql("SELECT count(*) FROM public.booking_requests;") == "2", "Retry keys are not scoped to each customer")
    print("PASS: cancellation replay does not rebook and another customer can use the same opaque key")

    long_stay = {**payload, "check_in": (check_in + timedelta(days=100)).isoformat(),
                 "check_out": (check_in + timedelta(days=190)).isoformat(),
                 "idempotency_key": "a33023fb-4f86-48f7-a6cf-99d916994e80"}
    a.request("create-booking", 422, data={**long_stay, "check_out": "9999-12-31"}, csrf=a.csrf())
    a.request("create-booking", 422, data={**long_stay, "check_out": (check_in + timedelta(days=191)).isoformat()}, csrf=a.csrf())
    booking90 = a.request("create-booking", 201, data=long_stay, csrf=a.csrf())["data"]
    detail90 = a.request("booking-detail", 200, query={"id": booking90["id"]})["data"]
    require(len(booking90["nights"]) == len(detail90["nights"]) == 90, "Booking/detail truncate the allowed stay")
    print("PASS: 90-night booking/detail complete; oversized creation rejected")

    # Equal priority: SQL gives day_of_week precedence over a seasonal range.
    # This fixture previously made the PHP quote disagree with the booking RPC.
    parity_day = check_in + timedelta(days=300)
    parity_end = parity_day + timedelta(days=1)
    sql(f"""
INSERT INTO public.rate_rules(unit_id,name,start_date,end_date,day_of_week,price,priority,updated_at) VALUES
(301,'Season at equal priority','{parity_day}','{parity_end}',NULL,310000,50,'2026-08-22T01:00:00+07:00'),
(301,'Weekday at equal priority',NULL,NULL,extract(dow from date '{parity_day}')::smallint+1,170000,50,'2026-08-21T19:00:00Z');
""")
    parity_body = {**payload, "check_in": parity_day.isoformat(), "check_out": parity_end.isoformat(),
                   "idempotency_key": "c33023fb-4f86-48f7-a6cf-99d916994e80"}
    parity_quote = a.request("booking-quote", 200, query={
        "unit_id": 301, "check_in": parity_day.isoformat(), "check_out": parity_end.isoformat(), "guests": 2,
    })["data"]
    parity_booking = a.request("create-booking", 201, data=parity_body, csrf=a.csrf())["data"]
    require(parity_quote["total_amount"] == parity_booking["total_amount"] == 180000,
            "PHP quote and SQL booking disagree on equal-priority rule precedence")
    require(parity_quote["nights"][0]["rate_rule_id"] == parity_booking["nights"][0]["rate_rule_id"],
            "PHP quote and SQL booking choose different rate rule IDs")
    print("PASS: equal-priority weekday/seasonal rule yields the same PHP quote and SQL booking price/rule")

    admin = BrowserSession(url.replace("/customer-api.php", "/api.php"))
    admin.request("login", 403, data={"identifier": "admin", "password": "admin123"}, csrf=admin.csrf())
    admin.request("login", 403, data={"identifier": "staff", "password": "staff123"}, csrf=admin.csrf())
    require(sql("SELECT string_agg(id::text || ':' || status, ',' ORDER BY id) FROM public.admins;")
            == "1:inactive,2:active,3:inactive,4:active", "Seed deactivation changed a rotated/custom account")
    admin.request("login", 200, data={"identifier": "manager", "password": PASS, "portal": "manager"}, csrf=admin.csrf())
    admin.request("login", 403, data={"identifier": "manager", "password": PASS, "portal": "admin"}, csrf=admin.csrf())
    admin.request("login", 200, data={"identifier": "fixture-owner", "password": PASS, "portal": "admin"}, csrf=admin.csrf())
    require(admin.request("check-auth", 200)["authenticated"] is True, "Custom owner could not authenticate")
    for action in ("admin-booking-status", "admin-booking-payment", "admin-review-moderate", "admin-contact-status",
                   "admin-property-save", "admin-property-status", "admin-unit-save", "admin-unit-status",
                   "admin-rate-rule-save", "admin-rate-rule-delete", "admin-promotion-save",
                   "internal-account-save", "internal-account-status", "logout"):
        admin.request(action, 405, data={"id": 1}, method="GET")
    sql("UPDATE public.admins SET status='inactive' WHERE id=4;")
    require(admin.request("check-auth", 200)["authenticated"] is False, "Disabled owner retained an authenticated session")
    admin.request("internal-accounts", 401)
    print("PASS: shared seed logins denied; rotated/custom accounts preserved; admin methods and session revocation enforced")


def main():
    for program in ("docker", "php", "openssl"):
        require(shutil.which(program), f"Required local tool not found: {program}")
    with ExitStack() as stack:
        directory = Path(stack.enter_context(tempfile.TemporaryDirectory(prefix="yh-php-smoke-")))
        port, token, sql = database(stack, "yh-php-" + secrets.token_hex(8))
        gateway, cert = tls_gateway(stack, directory, port)
        url = php_server(stack, directory, gateway, cert, token)
        exercise(url, sql)
        # Optional browser assertions run while the same real stack is alive.
        # Only a fixed repository test script is executed; the URL contains no key.
        if os.environ.get("YANGHOMESTAY_BROWSER_SMOKE") == "1":
            browser_env = dict(os.environ)
            browser_env["YANGHOMESTAY_TEST_BASE_URL"] = url.removesuffix("/backend/customer-api.php")
            subprocess.run(["node", str(ROOT / "customer" / "tests" / "browser-smoke.cjs")],
                           env=browser_env, check=True, timeout=180)


if __name__ == "__main__":
    main()
