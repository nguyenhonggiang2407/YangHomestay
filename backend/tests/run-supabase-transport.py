#!/usr/bin/env python3
"""Local HTTP/1.1 regression test; usage: python run-supabase-transport.py [--php PATH]."""

import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class TransportServer(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self):
        self.requests = []
        self.accepted_connections = 0
        super().__init__(("127.0.0.1", 0), TransportHandler)

    def get_request(self):
        connection = super().get_request()
        self.accepted_connections += 1
        return connection


class TransportHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *_args):
        pass

    def do_GET(self):
        self.respond()

    def do_POST(self):
        self.respond()

    def respond(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        self.server.requests.append({
            "method": self.command,
            "path": self.path,
            "body": body,
            "headers": {key.lower(): value for key, value in self.headers.items()},
        })
        index = len(self.server.requests)
        payload = json.dumps([{"id": index}]).encode("utf-8")
        self.send_response(201 if index == 2 else 200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        if index == 1:
            self.send_header("Content-Range", "0-0/7")
            self.send_header("X-First-Only", "first")
        elif index == 2:
            self.send_header("X-Post-Only", "post")
        else:
            self.send_header("X-Last-Only", "last")
        self.end_headers()
        self.wfile.write(payload)
        self.wfile.flush()


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--php", default="php", help="PHP executable with cURL enabled")
    args = parser.parse_args()
    # Ignore machine proxy configuration so the dummy key stays on loopback.
    env = {key: value for key, value in os.environ.items()
           if key.lower() not in {"http_proxy", "https_proxy", "all_proxy", "no_proxy"}}
    env["NO_PROXY"] = "127.0.0.1,localhost"
    script = Path(__file__).resolve().with_name("test-supabase-transport.php")

    with TransportServer() as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            result = subprocess.run(
                [args.php, str(script), f"http://127.0.0.1:{server.server_port}"],
                env=env, capture_output=True, text=True, timeout=30, check=False,
            )
        finally:
            server.shutdown()
            thread.join(timeout=5)

        require(result.returncode == 0, result.stderr.strip() or result.stdout.strip()
                or f"PHP exited with status {result.returncode}")
        requests = server.requests
        require(len(requests) == 3, "expected exactly three loopback requests")
        expected = [
            ("GET", "/rest/v1/transport?select=id&step=eq.first", b""),
            ("POST", "/rest/v1/transport?select=id", b'{"name":"local fixture"}'),
            ("GET", "/rest/v1/transport?step=eq.after_post", b""),
        ]
        for index, (request, (method, path, body)) in enumerate(zip(requests, expected), 1):
            require((request["method"], request["path"], request["body"]) == (method, path, body),
                    f"request {index} method, path, or body leaked from a previous call")
            require(request["headers"].get("apikey") == "transport-test-dummy-key"
                    and request["headers"].get("authorization") == "Bearer transport-test-dummy-key",
                    f"request {index} must use the dummy test credentials")
        first, post, last = [request["headers"] for request in requests]
        require(first.get("prefer") == "count=exact" and first.get("range") == "0-1",
                "first GET must send count and range headers")
        require(post.get("content-type") == "application/json"
                and post.get("prefer") == "return=representation" and "range" not in post,
                "POST must use its own JSON and Prefer headers")
        require("content-type" not in first and "content-type" not in last,
                "POST Content-Type must not leak into GET requests")
        require("prefer" not in last and "range" not in last,
                "request headers must reset before the final GET")
        require(server.accepted_connections == 1,
                f"expected one reused TCP connection; accepted {server.accepted_connections}")

    print(result.stdout.strip())
    print("PASS: GET -> POST -> GET methods, paths, bodies, and request headers stay isolated")
    print("PASS: all three requests reuse one TCP connection")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (AssertionError, OSError, subprocess.TimeoutExpired) as failure:
        print(f"FAIL: {failure}", file=sys.stderr)
        sys.exit(1)
