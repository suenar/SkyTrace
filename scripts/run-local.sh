#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if command -v node >/dev/null 2>&1; then
  skytrace_node=$(command -v node)
else
  skytrace_node="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node"
fi
if [ ! -x "$skytrace_node" ]; then
  echo 'Install Node.js 24+ and pnpm 11, then run pnpm install.' >&2
  exit 1
fi
if [ ! -d node_modules ]; then
  echo 'Run pnpm install --frozen-lockfile first.' >&2
  exit 1
fi
exec "$skytrace_node" --import tsx server/index.ts "$@"
