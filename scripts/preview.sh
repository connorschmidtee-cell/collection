#!/bin/sh
# Serve this repo at /collection/, the same path GitHub Pages uses.
set -eu
cd "$(dirname "$0")/.."
parent=$(mktemp -d)
ln -s "$(pwd)" "$parent/collection"
port="${PORT:-8765}"
echo "http://127.0.0.1:${port}/collection/"
exec python3 -m http.server "$port" --directory "$parent"
