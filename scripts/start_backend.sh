#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "Applying local D1 migrations..."
npm run db:migrate:local

echo "Starting local API server on http://127.0.0.1:8788..."
exec npm run dev:api
