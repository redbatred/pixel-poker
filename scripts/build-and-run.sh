#!/bin/sh
# Build the frontend + server into one binary and run it.
# The server then serves the game at http://<this-machine>:8080
set -e
cd "$(dirname "$0")/.."

echo "==> Building frontend..."
cd frontend && npm ci && npm run build && cd ..

echo "==> Building server..."
cd backend && go build -o pixel-poker . && cd ..

PORT="${PORT:-8080}"
echo "==> Starting Pixel Poker on port $PORT"
./backend/pixel-poker --port="$PORT"
