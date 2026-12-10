#!/usr/bin/python3 -I
"""Deploy the current main revision after its GitHub Actions checks succeed."""

import fcntl
import io
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tarfile
import time
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory
from urllib.request import Request, urlopen

LIVE = Path("/opt/diskcu-neighbors")
RELEASES = Path("/opt/diskcu-neighbors-releases")
REPO = "Vubni/diskcu-neighbors"
GIT_URL = f"https://github.com/{REPO}.git"
APP_URL = "https://diskcu.vubni.ru"
UNITS = ("diskcu-neighbors-web.service", "diskcu-neighbors-bot.service")
MODULES = {"auth.py", "bot.py", "server.py"}
REQUIRED = MODULES | {"static/index.html", "static/app.js", "static/style.css",
                      "static/map.js", "static/map.css"}
MAX_ARCHIVE = 8 * 1024 * 1024


def systemctl(*args, capture=False):
    result = subprocess.run(
        ["/usr/bin/systemctl", *args], check=True, timeout=30, text=True,
        stdout=subprocess.PIPE if capture else None,
    )
    return result.stdout.strip() if capture else None


def process_ids():
    pids = []
    for unit in UNITS:
        if systemctl("is-active", unit, capture=True) != "active":
            raise RuntimeError(f"{unit} is inactive")
        pid = int(systemctl("show", "-p", "MainPID", "--value", unit, capture=True))
        if pid <= 0:
            raise RuntimeError(f"{unit} has no running process")
        pids.append(pid)
    return pids


def get(path):
    return subprocess.check_output(
        ["/usr/bin/curl", "--fail", "--silent", "--show-error", "--max-time", "5",
         APP_URL + path],
        stderr=subprocess.DEVNULL,
        timeout=6,
    )


def check_production(release):
    app_js = (release / "static/app.js").read_bytes()
    for attempt in range(8):
        try:
            pids = process_ids()
            if json.loads(get("/config")).get("demo") is not False:
                raise RuntimeError("The live configuration is not in production mode")
            if get("/app.js") != app_js:
                raise RuntimeError("The public frontend does not match the release")
            time.sleep(2)
            if process_ids() != pids:
                raise RuntimeError("A service restarted during the health check")
            return
        except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as error:
            if attempt == 7:
                raise RuntimeError(f"Production health check failed: {error}") from None
            time.sleep(2)


def unpack(payload, directory):
    files = set()
    with tarfile.open(fileobj=io.BytesIO(payload), mode="r:") as archive:
        for member in archive:
            name = member.name
            path = PurePosixPath(name)
            static_dir = re.fullmatch(r"static(?:/[A-Za-z0-9_-]+)*", name)
            if member.isdir() and static_dir:
                continue
            if (not member.isfile() or name in files or str(path) != name
                    or (name not in MODULES and
                        not re.fullmatch(r"static/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*", name))):
                raise ValueError(f"Unexpected archive entry: {name!r}")
            target = directory / path
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.extractfile(member) as source, target.open("xb") as output:
                shutil.copyfileobj(source, output)
            target.chmod(0o644)
            files.add(name)
    if not REQUIRED <= files:
        raise ValueError(f"Missing application files: {', '.join(sorted(REQUIRED - files))}")
    return files


def activate(release, staging):
    link = staging / "live"
    link.symlink_to(release)
    os.replace(link, LIVE)


def matching_files(directory, release, files):
    return all((release / name).is_file()
               and (release / name).read_bytes() == (directory / name).read_bytes()
               for name in files)


def deploy(commit, payload):
    with TemporaryDirectory(prefix="stage-", dir=RELEASES) as temporary:
        staging = Path(temporary)
        candidate = staging / commit
        candidate.mkdir(mode=0o755)
        files = unpack(payload, candidate)
        if LIVE.is_symlink() and LIVE.resolve().name == commit:
            if not matching_files(candidate, LIVE, files):
                raise RuntimeError("The running revision no longer matches its archive")
            check_production(LIVE)
            print(f"{commit} is already deployed.")
            return

        release = RELEASES / commit
        if release.exists():
            if not matching_files(candidate, release, files):
                raise RuntimeError("The stored revision no longer matches its archive")
        else:
            candidate.rename(release)
        legacy = not LIVE.is_symlink()
        previous = RELEASES / "legacy" if legacy else LIVE.resolve(strict=True)
        if legacy and previous.exists():
            raise RuntimeError(f"Move {previous} aside before migrating the live directory again")
        if legacy:
            LIVE.rename(previous)
        try:
            activate(release, staging)
            systemctl("restart", *UNITS)
            check_production(release)
        except BaseException:
            if legacy:
                if LIVE.is_symlink():
                    LIVE.unlink()
                previous.rename(LIVE)
            else:
                activate(previous, staging)
            systemctl("restart", *UNITS)
            check_production(LIVE)
            print("Previous release restored.", file=sys.stderr)
            raise
        print(f"Deployed {commit}. Both services and the public frontend are healthy.")


def interrupted(signum, _frame):
    raise SystemExit(f"Deployment interrupted by signal {signum}")


def git(*args):
    return subprocess.check_output(
        ["/usr/bin/git", "-C", RELEASES / "repo.git", *args], timeout=30
    )


def ci_passed(commit):
    url = (f"https://api.github.com/repos/{REPO}/actions/workflows/ci-cd.yml/runs"
           f"?head_sha={commit}&branch=main&status=success&per_page=10")
    request = Request(url, headers={"Accept": "application/vnd.github+json",
                                    "User-Agent": "diskcu-neighbors-deploy"})
    with urlopen(request, timeout=10) as response:
        runs = json.load(response)["workflow_runs"]
    return any(run["head_sha"] == commit and run["conclusion"] == "success"
               and run["event"] in {"push", "workflow_dispatch"} for run in runs)


def sync():
    if not (RELEASES / "repo.git" / "HEAD").exists():
        subprocess.run(["/usr/bin/git", "init", "--quiet", "--bare", RELEASES / "repo.git"],
                       check=True, timeout=10)
    git("fetch", "--quiet", "--no-tags", GIT_URL, "refs/heads/main:refs/heads/main")
    commit = git("rev-parse", "refs/heads/main").decode().strip()
    applied = RELEASES / "applied-sha"
    failed = RELEASES / "failed-sha"
    previous = applied.read_text().strip() if applied.exists() else os.environ["DISKCU_BASELINE_SHA"]
    if commit == previous or (failed.exists() and failed.read_text().strip() == commit):
        return
    if not ci_passed(commit):
        print(f"Waiting for successful CI on {commit}.")
        return
    paths = (*sorted(MODULES), "static")
    if git("diff", "--name-only", "--no-ext-diff", previous, commit, "--", *paths):
        with TemporaryDirectory(dir=RELEASES) as temporary:
            archive = Path(temporary) / "application.tar"
            git("archive", "--format=tar", f"--output={archive}", commit, "--", *paths)
            if archive.stat().st_size > MAX_ARCHIVE:
                raise ValueError("Application archive is too large")
            try:
                deploy(commit, archive.read_bytes())
            except BaseException:
                failed.write_text(commit + "\n")
                raise
    else:
        check_production(LIVE)
        print(f"CI passed on {commit}. Application files are unchanged and production is healthy.")
    pending = RELEASES / ".applied-sha"
    pending.write_text(commit + "\n")
    pending.replace(applied)
    failed.unlink(missing_ok=True)


def main():
    signal.signal(signal.SIGTERM, interrupted)
    if sys.argv[1:] == ["--probe"]:
        check_production(LIVE)
        print("Both systemd services and the public frontend are healthy.")
        return
    if sys.argv[1:]:
        sys.exit("Usage: diskcu-neighbors-release [--probe]")
    with (RELEASES / ".lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        sync()


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, ValueError, tarfile.TarError, subprocess.SubprocessError) as error:
        sys.exit(f"Release failed: {error}")
