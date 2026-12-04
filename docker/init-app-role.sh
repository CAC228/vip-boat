#!/bin/sh
set -eu

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv app_password VIP_BOAT_DB_PASSWORD
CREATE ROLE vip_boat LOGIN PASSWORD :'app_password';
ALTER DATABASE vip_boat OWNER TO vip_boat;
REVOKE CONNECT ON DATABASE vip_boat FROM PUBLIC;
SQL
