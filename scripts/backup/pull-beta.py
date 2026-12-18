"""Save a verified backup from the running VPS release to the Windows PC."""

import argparse
import gzip
import json
import logging
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tarfile
from contextlib import closing, contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

ARCHIVE_NAME = re.compile(r"mockroom-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{12}[.]tar[.]gz")
SSH_COMMAND = "cd /opt/mockroom-beta && docker compose -f compose.beta.yaml exec -T trainer python -"
DATABASE_TABLES = {
    "history.sqlite3": {"sessions", "attempts", "discussions"},
    "beta.sqlite3": {"accounts", "account_credentials"},
}
RELEASE_FILES = {
    "release/build-info.json", "release/app/server.py", "release/web/index.html",
    "release/content/questions.json", "release/Dockerfile", "release/requirements.txt",
}


@contextmanager
def locked(directory):
    import msvcrt

    with (directory / "backup.lock").open("a+b") as lock:
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            yield False
            return
        try:
            yield True
        finally:
            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)


def verify(archive_path, scratch):
    # Read through gzip's end marker so truncation or a checksum error prevents publication.
    with gzip.open(archive_path, "rb") as compressed:
        while compressed.read(1024 * 1024):
            pass
    with tarfile.open(archive_path, "r:gz") as archive:
        if not RELEASE_FILES.issubset(archive.getnames()):
            raise ValueError("The release snapshot is incomplete")
        with archive.extractfile("manifest.json") as descriptor:
            manifest = json.load(descriptor)
        with archive.extractfile("release/build-info.json") as build_info:
            build = json.load(build_info)
        build_id = build.get("id")
        if (manifest.get("format") != 1 or manifest.get("build") != build
                or not isinstance(build_id, str) or not re.fullmatch(r"[0-9a-f]{12}", build_id)):
            raise ValueError("The release metadata does not match the backup")
        for name, required in DATABASE_TABLES.items():
            copy = scratch / name
            with archive.extractfile(f"data/{name}") as source, copy.open("wb") as target:
                shutil.copyfileobj(source, target)
            with closing(sqlite3.connect(copy.resolve().as_uri() + "?mode=ro", uri=True)) as db:
                if db.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
                    raise ValueError(f"{name} failed SQLite integrity checks")
                tables = {name for name, in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
                if not required.issubset(tables):
                    raise ValueError(f"{name} is missing expected tables")
        return build_id


def pull(destination, host, identity, known_hosts, now=False):
    with locked(destination) as acquired:
        if not acquired:
            logging.info("Another backup is running")
            return
        backups = [file for file in destination.iterdir() if file.is_file() and ARCHIVE_NAME.fullmatch(file.name)]
        if backups and not now:
            last = max(datetime.fromtimestamp(file.stat().st_mtime, timezone.utc) for file in backups)
            if datetime.now(timezone.utc) - last < timedelta(hours=23):
                logging.info("A recent verified backup exists")
                return

        with TemporaryDirectory(prefix="pending-", dir=destination) as work:
            scratch = Path(work)
            incoming = scratch / "incoming.tar.gz"
            command = [
                str(Path(os.environ["SystemRoot"]) / "System32/OpenSSH/ssh.exe"),
                "-T", "-i", str(identity), "-o", "IdentitiesOnly=yes", "-o", "BatchMode=yes",
                "-o", "StrictHostKeyChecking=yes", "-o", f'UserKnownHostsFile="{known_hosts}"',
                "-o", "ConnectTimeout=15", "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=3",
                host, SSH_COMMAND,
            ]
            exporter = Path(__file__).with_name("export-beta.py")
            with exporter.open("rb") as script, incoming.open("wb") as output:
                result = subprocess.run(command, stdin=script, stdout=output, stderr=subprocess.PIPE, timeout=180)
                if result.returncode:
                    message = result.stderr.decode("utf-8", "replace").strip()
                    raise RuntimeError(f"SSH export failed ({result.returncode}): {message}")
                output.flush()
                os.fsync(output.fileno())
            build_id = verify(incoming, scratch)
            stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
            backup = destination / f"mockroom-{stamp}-{build_id}.tar.gz"
            incoming.replace(backup)
            logging.info("Saved and checked %s (%d bytes)", backup.name, backup.stat().st_size)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--destination", required=True, type=Path)
    parser.add_argument("--host", default="root@82.147.89.79")
    parser.add_argument("--identity", default=Path.home() / ".ssh/ml_trainer_vps_ed25519", type=Path)
    parser.add_argument("--known-hosts", default=Path.home() / ".ssh/known_hosts", type=Path)
    parser.add_argument("--now", action="store_true", help="Run even if a recent backup exists")
    args = parser.parse_args()
    handlers = [logging.FileHandler(args.destination / "backup.log", encoding="utf-8")]
    if sys.stderr is not None:
        handlers.append(logging.StreamHandler())
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        handlers=handlers,
    )
    try:
        pull(args.destination, args.host, args.identity, args.known_hosts, args.now)
    except (OSError, RuntimeError, ValueError, tarfile.TarError, TimeoutError, subprocess.SubprocessError, sqlite3.Error):
        logging.exception("Backup failed")
        raise SystemExit(1)


if __name__ == "__main__":
    main()
