#!/usr/bin/env bash
# Download a full backup (database + media) from the server. Safe while the app is running.
#   TQUIZ_SSH=root@<IP> ./deploy/backup.sh [target dir, default ~/tquiz-backups]
# TQUIZ_SSH=local backs up the docker compose stack of this checkout instead.
set -euo pipefail

TARGET="${TQUIZ_SSH:?set TQUIZ_SSH=user@host}"
OUT_DIR="${1:-$HOME/tquiz-backups}"
umask 077
mkdir -p "$OUT_DIR"
OUT="$OUT_DIR/tquiz-$(date +%Y-%m-%d_%H-%M-%S).tgz"
trap 'rm -f "$OUT.partial"' EXIT

on_server() {
  if [ "$TARGET" = local ]; then
    (cd "$(dirname "$0")/.." && sh -c "$1")
  else
    ssh "$TARGET" "cd /opt/tquiz && $1"
  fi
}

# sqlite3's backup API gives a consistent copy even if the app writes at that moment.
on_server 'docker compose exec -T app python -' > "$OUT.partial" <<'PY'
import sqlite3, sys, tarfile, tempfile
from pathlib import Path

data = Path("/app/data")
with tempfile.TemporaryDirectory() as tmp:
    copy = Path(tmp) / "tquiz.db"
    source = sqlite3.connect(f"file:{data / 'tquiz.db'}?mode=ro", uri=True)
    target = sqlite3.connect(copy)
    source.backup(target)
    status = target.execute("PRAGMA integrity_check").fetchone()[0]
    target.close()
    source.close()
    if status != "ok":
        sys.exit(f"database is damaged: {status}")
    with tarfile.open(fileobj=sys.stdout.buffer, mode="w|gz") as tar:
        tar.add(copy, "data/tquiz.db")
        tar.add(data / "media", "data/media")
PY

tar tzf "$OUT.partial" >/dev/null
mv "$OUT.partial" "$OUT"
echo "saved: $OUT ($(du -h "$OUT" | cut -f1 | tr -d ' '))"
