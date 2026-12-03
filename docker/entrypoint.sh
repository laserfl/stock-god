#!/bin/sh
set -eu

DATA_DIR="${DATA_DIR:-/data}"
LEVELS_FILE="${LEVELS_FILE:-$DATA_DIR/levels.json}"

mkdir -p "$DATA_DIR" "$DATA_DIR/market"

# 首次启动时只播种关卡库，不播种测试用户/对局数据。
if [ ! -f "$LEVELS_FILE" ] && [ -f /app/seed/levels.json ]; then
  cp /app/seed/levels.json "$LEVELS_FILE"
fi

exec "$@"
