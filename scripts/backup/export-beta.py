"""Stream recoverable SQLite snapshots and the running Mockroom release."""

import json
import sqlite3
import sys
import tarfile
import time
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path("/opt/ml-trainer")
DATABASES = ("history.sqlite3", "beta.sqlite3")
SOURCE_PATHS = ("app", "content", "web", "Dockerfile", "requirements.txt", "build-info.json")


def snapshot(source, destination):
    deadline = time.monotonic() + 60

    def check_deadline(status, remaining, total):
        if time.monotonic() > deadline:
            raise TimeoutError(f"Creating a snapshot of {source.name} took too long")

    with closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True, timeout=5)) as live:
        with closing(sqlite3.connect(destination)) as copy:
            live.backup(copy, pages=128, progress=check_deadline, sleep=0.1)


def source_files(root):
    for path in SOURCE_PATHS:
        source = root / path
        if not source.exists():
            raise FileNotFoundError(source)
        candidates = sorted(source.rglob("*")) if source.is_dir() else [source]
        for candidate in candidates:
            relative = candidate.relative_to(root)
            if candidate.is_file() and not candidate.is_symlink() and all(
                not part.startswith(".") and part != "__pycache__" for part in relative.parts
            ) and candidate.suffix not in (".pyc", ".sqlite", ".sqlite3", ".db", ".key", ".pem", ".log"):
                yield candidate, relative


def export(root, output):
    with TemporaryDirectory(prefix="mockroom-backup-") as work:
        work = Path(work)
        # History first, so an account created during backup can still appear in the account snapshot.
        started = datetime.now(timezone.utc)
        for name in DATABASES:
            snapshot(root / "data" / name, work / name)
        build = json.loads((root / "build-info.json").read_text(encoding="utf-8"))
        manifest = {
            "format": 1,
            "started_at": started.isoformat(timespec="seconds"),
            "finished_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "build": build,
            "databases": list(DATABASES),
        }
        (work / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        with tarfile.open(fileobj=output, mode="w|gz", compresslevel=5) as archive:
            archive.add(work / "manifest.json", arcname="manifest.json", recursive=False)
            for name in DATABASES:
                archive.add(work / name, arcname=f"data/{name}", recursive=False)
            for source, relative in source_files(root):
                archive.add(source, arcname=f"release/{relative.as_posix()}", recursive=False)


if __name__ == "__main__":
    export(ROOT, sys.stdout.buffer)
