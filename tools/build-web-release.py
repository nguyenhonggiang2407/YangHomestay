#!/usr/bin/env python3
"""Build the PHP web deployment without repository internals or local secrets."""

import argparse
import hashlib
import json
import stat
import subprocess
import zipfile
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path, PurePosixPath


ROOT = Path(__file__).resolve().parents[1]
PHP_BASE = "6af0d6a7f8511462c1944978620b88a97eca1e9a"
ROOT_FILES = {".htaccess", "index.php", "robots.txt", "sitemap.xml"}
STATIC_ROOTS = {"customer", "admin", "manager", "staff", "assets"}
STATIC_EXTENSIONS = {".html", ".css", ".js", ".jpg", ".jpeg", ".png", ".webp", ".svg", ".ico", ".woff", ".woff2"}
PHP_ENDPOINTS = {"backend/api.php", "backend/customer-api.php", "backend/bootstrap.php", "backend/portal.php"}


def git(*arguments):
    return subprocess.check_output(["git", "-C", str(ROOT), *arguments]).decode("utf-8").strip()


def allowed(name):
    path = PurePosixPath(name)
    if name in {"assets/fonts/BeVietnamPro-OFL.txt", "assets/fonts/Lora-OFL.txt", "assets/js/vendor/NOTICE.txt"}:
        return True
    if name in ROOT_FILES or name in PHP_ENDPOINTS:
        return True
    if path.parts[0] in STATIC_ROOTS:
        return path.suffix.lower() in STATIC_EXTENSIONS
    return len(path.parts) == 3 and path.parts[:2] in {
        ("backend", "lib"), ("backend", "services")
    } and path.suffix == ".php"


def committed_entries(names, source_commit=None):
    """Read canonical blobs in batches, independent of checkout line endings."""
    if len(names) != len(set(names)) or any(
        not name or "\\" in name or ":" in name or any(ord(char) < 32 for char in name)
        or PurePosixPath(name).is_absolute()
        or ".." in PurePosixPath(name).parts
        or str(PurePosixPath(name)) != name
        for name in names
    ):
        raise SystemExit("Refusing unsafe or duplicate release paths.")
    if source_commit is None:
        source_commit = git("rev-parse", "HEAD")
    listing = subprocess.check_output([
        "git", "--literal-pathspecs", "-C", str(ROOT), "ls-tree", "-rz", source_commit, "--", *names
    ])
    objects = {}
    for record in listing.split(b"\0"):
        if not record:
            continue
        metadata, encoded_name = record.split(b"\t", 1)
        mode, kind, oid = metadata.decode("ascii").split()
        name = encoded_name.decode("utf-8")
        if mode not in {"100644", "100755"} or kind != "blob":
            raise SystemExit(f"Refusing non-regular committed file: {name}")
        objects[name] = oid
    if set(objects) != set(names):
        raise SystemExit("Committed release file selection is incomplete.")
    payload = subprocess.check_output([
        "git", "--literal-pathspecs", "-C", str(ROOT),
        "-c", "core.autocrlf=false", "-c", "core.eol=lf",
        "archive", "--format=zip", source_commit, "--", *names
    ])
    entries = {}
    with zipfile.ZipFile(BytesIO(payload)) as archive:
        members = [item for item in archive.infolist() if not item.is_dir()]
        if len(members) != len(names) or {item.filename for item in members} != set(names):
            raise SystemExit("Git archive omitted or duplicated a release file.")
        for item in members:
            if stat.S_ISLNK(item.external_attr >> 16):
                raise SystemExit(f"Refusing archived symlink: {item.filename}")
            data = archive.read(item)
            oid = objects[item.filename]
            algorithm = {40: "sha1", 64: "sha256"}.get(len(oid))
            if algorithm is None:
                raise SystemExit("Unsupported Git object format.")
            blob = b"blob " + str(len(data)).encode("ascii") + b"\0" + data
            if hashlib.new(algorithm, blob).hexdigest() != oid:
                # export-subst can change archive bytes without changing paths.
                raise SystemExit(f"Git archive changed committed bytes: {item.filename}")
            entries[item.filename] = data
    return entries


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="ZIP path outside the repository")
    args = parser.parse_args()
    if git("status", "--porcelain"):
        raise SystemExit("Commit the release first; the package must identify a clean source tree.")
    output = args.output.resolve()
    if output.is_relative_to(ROOT):
        raise SystemExit("Write the deployment ZIP outside the repository.")
    if output.exists():
        raise SystemExit("Output already exists; choose a new release filename.")
    source_commit = git("rev-parse", "HEAD")
    source_branch = git("branch", "--show-current")
    tracked = subprocess.check_output([
        "git", "-C", str(ROOT), "ls-tree", "-rz", "--name-only", source_commit
    ]).decode("utf-8").split("\0")
    names = [name for name in tracked if name and allowed(name)]
    if not ROOT_FILES.issubset(names) or not PHP_ENDPOINTS.issubset(names):
        raise SystemExit("Required web files are missing.")
    for name in names:
        path = ROOT / name
        if path.is_symlink() or not path.resolve().is_relative_to(ROOT):
            raise SystemExit(f"Refusing non-repository file: {name}")
    entries = committed_entries(names, source_commit)
    release = {
        "project": "YangHomestay",
        "runtime": "php-supabase",
        "sourceCommit": source_commit,
        "phpBaseCommit": PHP_BASE,
        "interfaceBaseCommit": "8fd35066813f13115d12c719a522e5562b0f01ac",
        "phpSafetySourceCommit": "0ac986d1714ac05337f79da7769afdee93c959ce",
        "requiredMigrationHead": "017_disable_shared_seed_accounts.sql",
        "frontendSourceCommit": source_commit,
        "sourceBranch": source_branch,
        "interfaceVersion": "2.0",
        "javaBackendDeployed": False,
        "builtAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    entries["release.json"] = (json.dumps(release, indent=2) + "\n").encode("utf-8")
    # Preserve a real revision time rather than ZIP's default 1980 timestamp.
    # PHP hosts may use modification times when revalidating cached bytecode.
    archive_time = datetime.fromisoformat(release["builtAt"]).timetuple()[:6]
    output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for name, data in sorted(entries.items()):
            entry = zipfile.ZipInfo(name, date_time=archive_time)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            entry.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(entry, data, compresslevel=6)
    with zipfile.ZipFile(output) as archive:
        if archive.testzip() is not None or set(archive.namelist()) != set(entries):
            raise SystemExit("Archive integrity verification failed.")
        if any((entry.external_attr >> 16) & 0o777 != 0o644 for entry in archive.infolist()):
            raise SystemExit("Archive files must be readable by the web server (0644).")
    manifest = {
        **release,
        "archiveSha256": hashlib.sha256(output.read_bytes()).hexdigest(),
        "files": {name: hashlib.sha256(data).hexdigest() for name, data in sorted(entries.items())},
    }
    output.with_suffix(".manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"archive": str(output), "files": len(entries), "bytes": output.stat().st_size, **release}, indent=2))


if __name__ == "__main__":
    main()
