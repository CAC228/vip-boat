#!/bin/sh
set -eu

export NODE_EXTRA_CA_CERTS="${NODE_EXTRA_CA_CERTS:-/app/certs/gigachat-ca.pem}"
if [ -d /app/media-seed ]; then
  cp -R /app/media-seed/. /app/public/media/
fi
exec docker-entrypoint.sh "$@"
