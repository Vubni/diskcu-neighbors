import io
import json
import os
import subprocess
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from deploy import release


def make_archive(files):
    stream = io.BytesIO()
    with tarfile.open(fileobj=stream, mode="w") as archive:
        for name, body in files.items():
            entry = tarfile.TarInfo(name)
            entry.size = len(body)
            archive.addfile(entry, io.BytesIO(body))
    return stream.getvalue()


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve()
        self.live = self.root / "live"
        self.live.mkdir()
        self.releases = self.root / "releases"
        self.releases.mkdir()
        settings = patch.multiple(release, LIVE=self.live, RELEASES=self.releases)
        settings.start()
        self.addCleanup(settings.stop)
        self.files = {name: b"original content" for name in sorted(release.REQUIRED)}
        self.original = make_archive(self.files)
        self.new = make_archive({**self.files, "static/app.js": b"new frontend"})
        release.unpack(self.original, self.live)

    def test_extracts_only_complete_application_archives(self):
        for files in (
            {"auth.py": b"only one module"},
            {**self.files, "notes.txt": b"not an application file"},
        ):
            with self.subTest(files=sorted(files)), tempfile.TemporaryDirectory() as directory:
                with self.assertRaises(ValueError):
                    release.unpack(make_archive(files), Path(directory))

    def test_archive_rejects_non_regular_entries(self):
        stream = io.BytesIO()
        with tarfile.open(fileobj=stream, mode="w") as archive:
            link = tarfile.TarInfo("static/link")
            link.type = tarfile.SYMTYPE
            link.linkname = "app.js"
            archive.addfile(link)
        with self.assertRaises(ValueError):
            release.unpack(stream.getvalue(), self.root / "staging")

    def test_activation_restarts_both_services_once_and_retry_is_idempotent(self):
        revision = "a" * 40
        with patch.object(release, "systemctl") as restart, patch.object(release, "check_production"):
            release.deploy(revision, self.new)
            release.deploy(revision, self.new)
        restart.assert_called_once_with("restart", *release.UNITS)
        self.assertEqual(self.live.resolve(), self.releases / revision)
        self.assertEqual((self.live / "static/app.js").read_bytes(), b"new frontend")
        self.assertEqual((self.releases / "legacy/static/app.js").read_bytes(), self.files["static/app.js"])

    def test_first_release_restores_original_directory_after_failed_health_check(self):
        with (
            patch.object(release, "systemctl") as restart,
            patch.object(release, "check_production", side_effect=[RuntimeError("unhealthy"), None]),
        ):
            with self.assertRaisesRegex(RuntimeError, "unhealthy"):
                release.deploy("a" * 40, self.new)
        self.assertFalse(self.live.is_symlink())
        self.assertEqual((self.live / "static/app.js").read_bytes(), self.files["static/app.js"])
        self.assertEqual(restart.call_count, 2)

    def test_failed_release_restores_the_previous_symlink(self):
        healthy_revision = "a" * 40
        with patch.object(release, "systemctl"), patch.object(release, "check_production"):
            release.deploy(healthy_revision, self.original)
        with (
            patch.object(release, "systemctl") as restart,
            patch.object(release, "check_production", side_effect=[RuntimeError("unhealthy"), None]),
        ):
            with self.assertRaisesRegex(RuntimeError, "unhealthy"):
                release.deploy("b" * 40, self.new)
        self.assertEqual(self.live.resolve(), self.releases / healthy_revision)
        self.assertEqual(restart.call_count, 2)

    def test_ci_requires_success_for_the_exact_deployable_sha(self):
        revision = "a" * 40
        push = {"head_sha": revision, "conclusion": "success", "event": "push"}
        scenarios = [
            ([], False),
            ([{**push, "head_sha": "b" * 40}], False),
            ([{**push, "conclusion": "failure"}], False),
            ([{**push, "event": "pull_request"}], False),
            ([{**push, "event": "workflow_dispatch"}], True),
            ([push], True),
        ]
        for runs, expected in scenarios:
            with self.subTest(runs=runs):
                with patch.object(release, "urlopen", return_value=io.BytesIO(
                    json.dumps({"workflow_runs": runs}).encode(),
                )) as fetch:
                    self.assertIs(release.ci_passed(revision), expected)
                url = fetch.call_args.args[0].full_url
                self.assertIn(f"head_sha={revision}", url)
                self.assertIn("branch=main", url)
                self.assertIn("workflows/ci-cd.yml/", url)

    def git(self, *args):
        return subprocess.check_output(
            ["git", "-C", str(self.origin), *args], stderr=subprocess.STDOUT, text=True,
        ).strip()

    def commit(self, path, text):
        (self.origin / path).write_text(text)
        self.git("add", path)
        self.git("-c", "user.email=tests@example.test", "-c", "user.name=Tests", "commit", "-qm", path)
        return self.git("rev-parse", "HEAD")

    def test_sync_waits_for_ci_skips_docs_deploys_code_and_does_not_repeat_failed_sha(self):
        self.origin = self.root / "origin"
        self.origin.mkdir()
        self.git("init", "--quiet", "--initial-branch=main")
        release.unpack(self.original, self.origin)
        self.git("add", ".")
        baseline = self.commit("README.md", "initial")

        with (
            patch.object(release, "GIT_URL", str(self.origin)),
            patch.dict(os.environ, {"DISKCU_BASELINE_SHA": baseline}),
            patch.object(release, "ci_passed") as ci,
            patch.object(release, "deploy") as deploy,
            patch.object(release, "check_production") as health,
        ):
            applied = self.releases / "applied-sha"
            docs = self.commit("README.md", "documentation update")
            ci.return_value = False
            release.sync()
            ci.assert_called_once_with(docs)
            self.assertFalse(applied.exists())
            deploy.assert_not_called()

            ci.return_value = True
            release.sync()
            self.assertEqual(applied.read_text().strip(), docs)
            deploy.assert_not_called()
            health.assert_called_once_with(self.live)

            code = self.commit("static/app.js", "frontend update")
            release.sync()
            self.assertEqual(applied.read_text().strip(), code)
            candidate, payload = deploy.call_args.args
            self.assertEqual(candidate, code)
            with tarfile.open(fileobj=io.BytesIO(payload)) as archive:
                self.assertEqual(archive.extractfile("static/app.js").read(), b"frontend update")

            deploy.side_effect = RuntimeError("unhealthy")
            broken = self.commit("static/app.js", "another frontend update")
            with self.assertRaisesRegex(RuntimeError, "unhealthy"):
                release.sync()
            self.assertEqual(applied.read_text().strip(), code)
            self.assertEqual((self.releases / "failed-sha").read_text().strip(), broken)
            release.sync()
            self.assertEqual(deploy.call_count, 2)
