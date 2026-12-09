#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

ENV_SOURCE="${1:-$HOME/.env.prod}"
# Only public build settings are read from this file. The shared deployment
# preserves hosted credentials and checks Storage before moving traffic.
exec node scripts/cloud-run.mjs deploy --env-file "$ENV_SOURCE"
