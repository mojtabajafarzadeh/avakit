#!/usr/bin/env bash
# Local run script for avakit: starts the Python host (FastAPI + WebSocket + SQLite)
# on 127.0.0.1:8765 using the project venv. Prints the URL and the session token.
# Stop with Ctrl+C (SIGINT) or SIGTERM: the supervisor shuts down all engine process
# groups cleanly.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$ROOT/apps/server"
VENV="$SERVER_DIR/.venv"
PY="$VENV/bin/python"

HOST="${AVAKIT_HOST:-127.0.0.1}"
PORT="${AVAKIT_PORT:-8765}"

if [ ! -x "$PY" ]; then
  echo "venv not found at $VENV; creating it (system-site-packages) ..." >&2
  python3 -m venv --system-site-packages "$VENV"
  "$VENV/bin/python" -m pip install -r "$SERVER_DIR/requirements.txt" pypdfium2==5.16.0
fi

if [ -z "${AVAKIT_TOKEN:-}" ]; then
  export AVAKIT_TOKEN="$("$PY" -c 'import secrets; print(secrets.token_urlsafe(32))')"
fi
export AVAKIT_HOST="$HOST"
export AVAKIT_PORT="$PORT"

echo "avakit host: http://localhost:${PORT}"
echo "API token:   ${AVAKIT_TOKEN}"
echo "data dir:    ${AVAKIT_DATA_DIR:-$HOME/.local/share/avakit}"
echo "Press Ctrl+C to stop."

# exec so SIGINT/SIGTERM go straight to uvicorn; its lifespan shutdown closes all engines.
exec "$PY" -m uvicorn avakit.main:create_app --factory \
  --app-dir "$SERVER_DIR" \
  --host "$HOST" --port "$PORT" --log-level info
