#!/bin/sh
set -eu

# Прежний Compose перекрывает настройку образа пустой строкой.
export NODE_EXTRA_CA_CERTS="${NODE_EXTRA_CA_CERTS:-/app/certs/gigachat-ca.pem}"
exec docker-entrypoint.sh "$@"
