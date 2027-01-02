#!/usr/bin/env bash
# Proves that a backup of the local database can be put back on an empty server.
# It reads the local database, and restores into a container of its own that it removes afterwards.
set -euo pipefail

source_container=fgos-postgres
restored="fgos-restore-check-$$"
user=$(docker exec "$source_container" printenv POSTGRES_USER)
database=$(docker exec "$source_container" printenv POSTGRES_DB)
image=$(docker inspect --format '{{.Config.Image}}' "$source_container")
folder=$(mktemp -d)
trap 'docker rm --force --volumes "$restored" >/dev/null 2>&1 || true; rm -rf "$folder"' EXIT

docker exec "$source_container" pg_dump --username "$user" --format custom "$database" >"$folder/backup.dump"
echo "Backup: $(du -h "$folder/backup.dump" | cut -f1)"

docker run --detach --name "$restored" --env POSTGRES_USER="$user" --env POSTGRES_DB="$database" \
  --env POSTGRES_PASSWORD=only-for-this-check "$image" >/dev/null
# Over TCP, because the server that sets itself up first listens on its socket only.
ready() { docker exec "$restored" pg_isready --quiet --host 127.0.0.1 --username "$user"; }
for _ in $(seq 60); do ready && break || sleep 1; done
ready

# Roles belong to the server and are in no backup of a database.
docker exec "$restored" psql --quiet --username "$user" --dbname "$database" --set ON_ERROR_STOP=1 \
  --command 'CREATE ROLE fgos_scoped NOLOGIN' --command "GRANT fgos_scoped TO \"$user\""
docker exec --interactive "$restored" pg_restore --username "$user" --dbname "$database" \
  --exit-on-error <"$folder/backup.dump"

# The number of rows in every table, and of the policies that keep families apart.
summary="SELECT format('SELECT %L, count(*) FROM %I', tablename, tablename) FROM pg_tables
  WHERE schemaname = 'public' ORDER BY tablename \gexec
  SELECT 'policies', count(*) FROM pg_policies WHERE schemaname = 'public';"
count() { docker exec --interactive "$1" psql --no-align --tuples-only --username "$user" --dbname "$database" <<<"$summary"; }
count "$source_container" >"$folder/before"
count "$restored" >"$folder/after"
diff "$folder/before" "$folder/after"
echo "Restored: $(wc -l <"$folder/after") lines are the same."
