#!/bin/sh
set -eu

DATA_DIR="${DATA_DIR:-/data}"
LEVELS_FILE="${LEVELS_FILE:-$DATA_DIR/levels.json}"
SEED_VERSION="${LEVELS_SEED_VERSION:-1}"
VERSION_FILE="$DATA_DIR/.levels_seed_version"

mkdir -p "$DATA_DIR" "$DATA_DIR/market"

# 首次启动或种子版本变化时播种关卡库；日常重启不覆盖后台改过的关卡。
NEED_SEED=0
if [ ! -f "$LEVELS_FILE" ]; then
  NEED_SEED=1
elif [ "$(cat "$VERSION_FILE" 2>/dev/null || true)" != "$SEED_VERSION" ]; then
  NEED_SEED=1
fi

if [ "$NEED_SEED" = "1" ] && [ -f /opt/application/seed/levels.json ]; then
  cp /opt/application/seed/levels.json "$LEVELS_FILE"
  printf '%s' "$SEED_VERSION" > "$VERSION_FILE"
  # 这次是"换了新种子"，要让对象存储里的旧关卡库让位，不能反被它盖回去
  export LEVELS_SEED_FRESH=1
fi

# 有对象存储配置时，启动前把关卡库和账号库拉回来（失败不阻断启动）。
if [ -n "${TOS_AK:-}" ] && [ -f /opt/application/server/scripts/sync.js ]; then
  node /opt/application/server/scripts/sync.js || echo "[sync] skip"
fi

exec node /opt/application/server/server.js
