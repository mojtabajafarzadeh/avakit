#!/usr/bin/env bash
# Thin wrapper: engines are built and installed by avakit-core (install-engines.sh).
# Usage: ./install-engines.sh [engine ids...]   (default: tinyasr pokka dpdfnet bina llm-api llama tinytranslate; echo also works)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

CORE=""
for candidate in "$ROOT/core" "$ROOT/../avakit-core"; do
  if [ -f "$candidate/install-engines.sh" ]; then
    CORE="$(cd "$candidate" && pwd)"
    break
  fi
done
if [ -z "$CORE" ]; then
  echo "avakit-core not found; clone https://github.com/mojtabajafarzadeh/avakit-core.git beside this repo (../avakit-core) or into core/" >&2
  exit 1
fi

exec "$CORE/install-engines.sh" "$@"
