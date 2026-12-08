"""Regression coverage for canonical release bytes and Git archive transforms."""
import importlib.util
import subprocess
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("web_release", Path(__file__).with_name("build-web-release.py"))
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


class CanonicalReleaseTest(unittest.TestCase):
    def test_canonical_bytes_and_nonregular_or_transformed_blobs(self):
        with tempfile.TemporaryDirectory(prefix="yang-release-test-") as directory:
            fixture = Path(directory)
            original_root = builder.ROOT
            builder.ROOT = fixture
            self.addCleanup(setattr, builder, "ROOT", original_root)

            def git(*arguments):
                return subprocess.check_output([
                    "git", "-C", str(fixture), "-c", "user.name=Release Fixture",
                    "-c", "user.email=release-fixture@example.invalid",
                    "-c", "core.autocrlf=true", *arguments
                ], stderr=subprocess.STDOUT)

            git("init", "--quiet")
            git("config", "core.autocrlf", "true")
            (fixture / "backend").mkdir()
            path = fixture / "backend/api.php"
            canonical = b"<?php\n// $Format:%H$\necho 'fixture';\n"
            path.write_bytes(canonical)
            (fixture / "backend/literal[1].php").write_bytes(b"<?php // literal filename\n")
            (fixture / "backend/literal1.php").write_bytes(b"<?php // different filename\n")
            attributes = fixture / ".gitattributes"
            attributes.write_bytes(b"backend/api.php text\n")
            git("add", ".")
            git("commit", "--quiet", "-m", "Canonical fixture")
            # Ask Git to materialize a clean CRLF checkout of the LF blob.
            # A builder that reads the worktree would package different bytes.
            path.unlink()
            git("checkout", "--", "backend/api.php")
            self.assertEqual(path.read_bytes(), canonical.replace(b"\n", b"\r\n"))
            self.assertEqual(git("status", "--porcelain"), b"")
            self.assertEqual(builder.committed_entries(["backend/api.php", "backend/literal[1].php"]), {
                "backend/api.php": canonical,
                "backend/literal[1].php": b"<?php // literal filename\n",
            })
            with self.assertRaisesRegex(SystemExit, "unsafe"):
                builder.committed_entries(["../api.php"])

            attributes.write_bytes(b"backend/api.php text export-subst\n")
            git("add", ".gitattributes")
            git("commit", "--quiet", "-m", "Archive substitution fixture")
            with self.assertRaisesRegex(SystemExit, "changed committed bytes"):
                builder.committed_entries(["backend/api.php"])

            # Git may materialize a symlink as a regular file on Windows;
            # the committed mode must still be rejected before archiving.
            oid = git("rev-parse", "HEAD:backend/api.php").decode().strip()
            git("update-index", "--cacheinfo", f"120000,{oid},backend/api.php")
            git("commit", "--quiet", "-m", "Symlink mode fixture")
            with self.assertRaisesRegex(SystemExit, "non-regular committed file"):
                builder.committed_entries(["backend/api.php"])


if __name__ == "__main__":
    unittest.main()
