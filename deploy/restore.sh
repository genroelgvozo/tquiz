#!/usr/bin/env bash
# Replace the server's data with a backup made by backup.sh. The current data is kept next to it.
#   TQUIZ_SSH=root@<IP> ./deploy/restore.sh ~/tquiz-backups/tquiz-....tgz
# TQUIZ_SSH=local restores into the docker compose stack of this checkout instead.
set -euo pipefail

TARGET="${TQUIZ_SSH:?set TQUIZ_SSH=user@host}"
ARCHIVE="${1:?usage: restore.sh <backup.tgz>}"
tar tzf "$ARCHIVE" data/tquiz.db data/media >/dev/null

echo "All quizzes, media and the current game on '$TARGET' will be replaced with $ARCHIVE"
read -r -p "Type yes to continue: " answer
[ "$answer" = yes ] || { echo "cancelled"; exit 1; }

# Unpack first, so a broken upload never touches the live data.
SCRIPT='set -eu
rm -rf data.restore
mkdir data.restore
tar xzf - -C data.restore
test -f data.restore/data/tquiz.db
old="data.before-restore-$(date +%Y-%m-%d_%H-%M-%S)"
docker compose stop app </dev/null
if [ -e data ]; then mv data "$old"; echo "previous data: $PWD/$old"; fi
mv data.restore/data data
rmdir data.restore
docker compose up -d --force-recreate --no-deps app </dev/null
for _ in $(seq 1 30); do
  if docker compose exec -T app python -c "import urllib.request; urllib.request.urlopen(\"http://127.0.0.1:8000/api/health\")" </dev/null 2>/dev/null; then
    echo "restored, app is up"
    exit 0
  fi
  sleep 2
done
echo "app did not become healthy, see: docker compose logs app" >&2
exit 1'

if [ "$TARGET" = local ]; then
  exec < "$ARCHIVE"
  cd "$(dirname "$0")/.."
  sh -c "$SCRIPT"
else
  ssh "$TARGET" "cd /opt/tquiz && sh -c '$SCRIPT'" < "$ARCHIVE"
fi
