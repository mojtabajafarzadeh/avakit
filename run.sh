#!/usr/bin/env bash
# Local run script for avakit: starts the app shell (avakit_app) on top of avakit-core
# (FastAPI + WebSocket + SQLite) on 127.0.0.1:8765 using the project venv. Prints the URL and
# the session token. Stop with Ctrl+C (SIGINT) or SIGTERM: the supervisor shuts down all engine
# process groups cleanly.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$ROOT/apps/server"
CORE_DIR="$ROOT/core"
VENV="$SERVER_DIR/.venv"
PY="$VENV/bin/python"

HOST="${AVAKIT_HOST:-127.0.0.1}"
PORT="${AVAKIT_PORT:-8765}"

if [ ! -f "$CORE_DIR/python/avakit/main.py" ]; then
  echo "core submodule is missing at $CORE_DIR; run: git submodule update --init --recursive" >&2
  exit 1
fi

if [ ! -x "$PY" ]; then
  echo "venv not found at $VENV; creating it (system-site-packages) ..." >&2
  python3 -m venv --system-site-packages "$VENV"
fi

if ! "$PY" -c "import avakit, avakit_app" >/dev/null 2>&1; then
  echo "installing avakit-core and the avakit app shell into $VENV ..." >&2
  "$PY" -m pip install -r "$CORE_DIR/python/requirements.txt"
  "$PY" -m pip install -e "$CORE_DIR/python" -e "$SERVER_DIR"
fi

if [ -z "${AVAKIT_TOKEN:-}" ]; then
  export AVAKIT_TOKEN="$("$PY" -c 'import secrets; print(secrets.token_urlsafe(32))')"
fi
export AVAKIT_HOST="$HOST"
export AVAKIT_PORT="$PORT"

DATA_DIR="$("$PY" -c 'from avakit.infrastructure import paths; print(paths.data_root())')"

echo "avakit host: http://localhost:${PORT}"
echo "API token:   ${AVAKIT_TOKEN}"
echo "data dir:    ${DATA_DIR}"
echo "Open:         http://localhost:${PORT}/#token=${AVAKIT_TOKEN}"
if [ "$(uname -s)" = "Linux" ] && grep -qi microsoft /proc/version 2>/dev/null; then
  echo "In a browser on Windows use http://localhost:${PORT}/#token=${AVAKIT_TOKEN} (WSL2 forwards localhost)."
fi
echo "Press Ctrl+C to stop."

# exec so SIGINT/SIGTERM go straight to uvicorn; its lifespan shutdown closes all engines.
exec "$PY" -m uvicorn avakit_app.main:create_app --factory \
  --app-dir "$SERVER_DIR" \
  --host "$HOST" --port "$PORT" --log-level info
