#!/usr/bin/env bash
set -euo pipefail

CONFIG_FILE="/etc/testcase-manager/config.env"
RUNTIME_FILE="/var/lib/testcase-manager/runtime.env"

if [ -f "$CONFIG_FILE" ]; then
    set -a
    # shellcheck disable=SC1090
    . "$CONFIG_FILE"
    set +a
fi

if [ -f "$RUNTIME_FILE" ]; then
    set -a
    # shellcheck disable=SC1090
    . "$RUNTIME_FILE"
    set +a
fi

PY_BIN="${TC_PYTHON_BIN:-/usr/bin/python3}"
HOST="${TC_HOST:-127.0.0.1}"
PORT="${TC_PORT:-8020}"

cd /usr/share/testcase-manager/backend
exec "$PY_BIN" -m uvicorn standalone:app --host "$HOST" --port "$PORT"
