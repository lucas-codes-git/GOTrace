#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
FRONTEND_DIR="$ROOT_DIR/frontend"
GTFS_DIR="$ROOT_DIR/data/gtfs/go"
SERVER_PID=""

cleanup() {
  trap - EXIT INT TERM
  if [[ -n "$SERVER_PID" ]]; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
  rm -f "$SERVER_BIN"
  rmdir "$TEMP_DIR" 2>/dev/null || true
}

for command_name in go npm; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    printf 'Error: %s is required.\n' "$command_name" >&2
    exit 1
  fi
done

if [[ ! -f "$ROOT_DIR/.env" ]]; then
  printf 'Error: missing .env. Add your METROLINX_KEY before starting GOTrace.\n' >&2
  exit 1
fi
if ! grep -Eq '^[[:space:]]*(export[[:space:]]+)?METROLINX_KEY[[:space:]]*=[[:space:]]*[^[:space:]#]' "$ROOT_DIR/.env"; then
  printf 'Error: .env must contain a non-empty METROLINX_KEY entry.\n' >&2
  exit 1
fi

for filename in routes.txt trips.txt stops.txt stop_times.txt shapes.txt; do
  if [[ ! -f "$GTFS_DIR/$filename" ]]; then
    printf 'Error: missing %s. Put routes.txt, trips.txt, stops.txt, stop_times.txt, and shapes.txt in data/gtfs/go.\n' "$filename" >&2
    exit 1
  fi
done

if [[ ! -d "$FRONTEND_DIR/node_modules" ]]; then
  printf 'Installing frontend dependencies...\n'
  (cd "$FRONTEND_DIR" && npm ci)
fi

GO_EXE="$(go env GOEXE)"
TEMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/gotrace-dev.XXXXXX")"
SERVER_BIN="$TEMP_DIR/gotrace-server$GO_EXE"
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

printf 'Building GOTrace API...\n'
(cd "$ROOT_DIR" && go build -o "$SERVER_BIN" ./cmd/server)

(
  cd "$ROOT_DIR"
  exec "$SERVER_BIN"
) &
SERVER_PID=$!

printf 'Starting frontend at http://127.0.0.1:5173\n'
printf 'Press Ctrl+C to stop both servers.\n'
cd "$FRONTEND_DIR"
npm run dev
