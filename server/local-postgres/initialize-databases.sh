#!/bin/sh
# Makes timeline's roles and databases on a new Postgres, then gives each database the grants production gives
# it, so a query the app role may not run fails here too. It reads this directory at /timeline-postgres.
# docker-compose.yml mounts the directory there, and the postgres image's entrypoint runs this script on a new
# data directory. server/src/test/start-postgres.ts copies the directory into the Postgres it starts, then runs
# this script there.
#
# converge-owner-and-app-role.sql is the script production runs on each database, byte for byte: homelab's
# k3s-cluster/postgres/converge-owner-and-app-role.sql at commit b02b8dcb2dd24463d4ea5f679ea095fd4d3f2cad. Copy
# it again when that file changes.
set -eu

files=/timeline-postgres
user=${POSTGRES_USER:-postgres}

psql -X -q -v ON_ERROR_STOP=1 -U "$user" -d postgres -f "$files/create-roles-and-databases.sql"
for database in timeline timeline_test; do
  psql -X -q -At -U "$user" -d "$database" -v owner=timeline -v app=timeline_app \
    -f "$files/converge-owner-and-app-role.sql"
done
