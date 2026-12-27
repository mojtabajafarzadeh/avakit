#!/usr/bin/env bash
# Thin wrapper: engines are built and installed by avakit-core (core/install-engines.sh).
# Usage: ./install-engines.sh [engine ids...]   (default: tinyasr pokka dpdfnet bina; echo also works)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CORE="$ROOT/core"

if [ ! -f "$CORE/install-engines.sh" ]; then
  echo "core submodule is missing at $CORE; run: git submodule update --init --recursive" >&2
  exit 1
fi

exec "$CORE/install-engines.sh" "$@"
