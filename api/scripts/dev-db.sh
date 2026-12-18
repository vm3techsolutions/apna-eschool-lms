#!/bin/bash
# Dev-pod helper: runs PostgreSQL with its data directory inside /app (persists across pod restarts).
# On Hostinger/AWS use a managed/system PostgreSQL and set DATABASE_URL instead.
set -e
PGBIN=/usr/lib/postgresql/15/bin
DATA=/app/api/.pgdata
if [ ! -x "$PGBIN/pg_ctl" ]; then
  apt-get install -y -q postgresql >/tmp/pg_install.log 2>&1 || (apt-get update -q && apt-get install -y -q postgresql >/tmp/pg_install.log 2>&1)
fi
FRESH=0
if [ ! -f "$DATA/PG_VERSION" ]; then
  mkdir -p "$DATA" && chown postgres:postgres "$DATA" && chmod 700 "$DATA"
  su postgres -c "$PGBIN/initdb -D $DATA -U postgres --auth=trust" >/tmp/initdb.log 2>&1
  FRESH=1
fi
chown -R postgres:postgres "$DATA"
mkdir -p /var/run/postgresql && chown postgres:postgres /var/run/postgresql
pg_ctlcluster 15 main stop >/dev/null 2>&1 || true
if ! su postgres -c "$PGBIN/pg_ctl -D $DATA status" >/dev/null 2>&1; then
  su postgres -c "$PGBIN/pg_ctl -D $DATA -l /tmp/postgres.log -o '-p 5432 -k /var/run/postgresql' start -w"
fi
if [ "$FRESH" = "1" ]; then
  su postgres -c "psql -h /var/run/postgresql -c \"CREATE USER apna WITH PASSWORD 'apna_dev_pw' CREATEDB;\""
  su postgres -c "psql -h /var/run/postgresql -c \"CREATE DATABASE apnaeschool OWNER apna;\""
  cd /app/api && npx prisma migrate deploy && node prisma/seed.js
fi
