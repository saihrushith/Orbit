#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
tar --mtime=@0 --owner=0 --group=0 --mode='u+rw,go+r' -czf "${1:-/tmp/orbit-database.tar.gz}" \
  vps-db/ats-api-workflow.json vps-db/check-request.sheets-api.js vps-db/sheet-sources.js \
  vps-db/sync/engine.js vps-db/sync/planner.js \
  vps-db/data-api/build.js vps-db/data-api/query.js vps-db/data-api/prepare.js \
  vps-db/direct-api/package*.json vps-db/direct-api/ats.mjs vps-db/direct-api/server.mjs \
  vps-db/direct-api/errors.mjs vps-db/direct-api/sheets.mjs vps-db/direct-api/drive.mjs vps-db/direct-api/googleVault.mjs vps-db/direct-api/database.mjs vps-db/direct-api/mappings.mjs \
  vps-db/direct-api/content.mjs vps-db/direct-api/data.mjs
sha256sum "${1:-/tmp/orbit-database.tar.gz}"
