#!/usr/bin/env bash
# Local run script for avakit: starts the app shell (avakit_app) on top of avakit-core
# (FastAPI + WebSocket + SQLite) on 127.0.0.1:8765 using the project venv. Prints the URL and
# the session token. Stop with Ctrl+C (SIGINT) or SIGTERM: the supervisor shuts down all engine
# process groups cleanly.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$ROOT/apps/server"
VENV="$SERVER_DIR/.venv"
PY="$VENV/bin/python"

HOST="${AVAKIT_HOST:-127.0.0.1}"
PORT="${AVAKIT_PORT:-8765}"

CORE_DIR=""
for candidate in "$ROOT/core" "$ROOT/../avakit-core"; do
  if [ -f "$candidate/python/avakit/main.py" ]; then
    CORE_DIR="$(cd "$candidate" && pwd)"
    break
  fi
done
if [ -z "$CORE_DIR" ]; then
  echo "avakit-core not found; clone https://github.com/mojtabajafarzadeh/avakit-core.git beside this repo (../avakit-core) or into core/" >&2
  exit 1
fi

if [ ! -x "$PY" ]; then
  echo "venv not found at $VENV; creating it (system-site-packages) ..." >&2
  python3 -m venv --system-site-packages "$VENV"
fi

if ! "$PY" -c "import avakit, avakit_app" >/dev/null 2>&1; then
  echo "installing avakit-core ($CORE_DIR) and the avakit app shell into $VENV ..." >&2
  "$PY" -m pip install -r "$CORE_DIR/python/requirements.txt"
  "$PY" -m pip install -e "$CORE_DIR/python" -e "$SERVER_DIR"
fi

DATA_DIR="$("$PY" -c 'from avakit.infrastructure import paths; print(paths.data_root())')"

# Existing installations from an older avakit-core get newly added engines built and installed
# automatically (a failed build only warns, so the app still starts).
installed_engines=0
for installed_manifest in "$DATA_DIR"/engines/*/engine.json; do
  if [ -f "$installed_manifest" ]; then
    installed_engines=$((installed_engines + 1))
  fi
done
if [ "$installed_engines" -gt 0 ]; then
  missing_engines=()
  for manifest in "$CORE_DIR"/engines/*/engine.json; do
    if [ ! -f "$manifest" ]; then
      continue
    fi
    id="$(basename "$(dirname "$manifest")")"
    if [ "$id" = "echo" ]; then
      continue
    fi
    if [ ! -f "$DATA_DIR/engines/$id/engine.json" ] || [ ! -x "$DATA_DIR/engines/$id/engine-$id" ]; then
      missing_engines+=("$id")
    fi
  done
  if [ ${#missing_engines[@]} -gt 0 ]; then
    echo "installing missing engines: ${missing_engines[*]} (this can take a few minutes) ..." >&2
    "$CORE_DIR/install-engines.sh" "${missing_engines[@]}" || \
      echo "warning: some engines could not be installed; see the output above." >&2
  fi
  # Refresh installed engine manifests from this avakit-core checkout so new manifest fields
  # (such as `api_model`) reach existing installations without rebuilding their binaries.
  for manifest in "$CORE_DIR"/engines/*/engine.json; do
    if [ ! -f "$manifest" ]; then
      continue
    fi
    id="$(basename "$(dirname "$manifest")")"
    dest="$DATA_DIR/engines/$id/engine.json"
    if [ -f "$dest" ] && ! cmp -s "$manifest" "$dest"; then
      cp "$manifest" "$dest"
      echo "updated engine manifest: $id" >&2
    fi
  done
fi

if [ -z "${AVAKIT_TOKEN:-}" ]; then
  export AVAKIT_TOKEN="$("$PY" -c 'import secrets; print(secrets.token_urlsafe(32))')"
fi
export AVAKIT_HOST="$HOST"
export AVAKIT_PORT="$PORT"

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
