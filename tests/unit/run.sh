#!/bin/bash
# Runs the unit tests with throwaway settings and data
set -e

TESTS_DIR="$(cd "$(dirname "$0")" && pwd)"
WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

cp "$TESTS_DIR"/../../schemas/*.xml "$WORK_DIR/"
glib-compile-schemas --strict "$WORK_DIR"

export TZ=Europe/Istanbul
export XDG_DATA_HOME="$WORK_DIR/data"
export GSETTINGS_BACKEND=memory
export GSETTINGS_SCHEMA_DIR="$WORK_DIR"

status=0
for file in "$TESTS_DIR"/*.test.js; do
    gjs -m "$file" || status=1
done
exit $status
