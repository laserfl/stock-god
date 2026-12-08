#!/bin/sh
set -eu

DATA_DIR="${DATA_DIR:-/data}"
LEVELS_FILE="${LEVELS_FILE:-$DATA_DIR/levels.json}"
VERSION_FILE="$DATA_DIR/.levels_seed_version"
SEED="/opt/application/seed/levels.json"
SYNC="/opt/application/server/scripts/sync.js"

mkdir -p "$DATA_DIR" "$DATA_DIR/market"

HAVE_SYNC=0
if [ -n "${TOS_AK:-}" ] && [ -f "$SYNC" ]; then
  HAVE_SYNC=1
fi

# 1) 先把对象存储里的关卡库拉回来：远端有就以远端为准。
#    后台调整的顺序、新增/删除的关卡都写在远端，不能被镜像里的种子盖掉。
#    退出码：0 成功 / 2 远端为空（首次部署）/ 1 拉取异常（网络、权限等）
PULL=1
if [ "$HAVE_SYNC" = "1" ]; then
  node "$SYNC" pull || PULL=$?
fi

# 2) 只有远端确实为空（首次部署）才用镜像种子播种，并推回对象存储。
#    拉取异常时绝不播种、绝不回写，宁可这一次用镜像种子只读启动，
#    也不能把运营中的关卡库覆盖成镜像种子。
if [ ! -f "$LEVELS_FILE" ] && [ -f "$SEED" ]; then
  cp "$SEED" "$LEVELS_FILE"
  printf '%s' "${LEVELS_SEED_VERSION:-1}" > "$VERSION_FILE"
  if [ "$PULL" = "2" ] && [ "$HAVE_SYNC" = "1" ]; then
    node "$SYNC" seed || echo "[sync] seed push skip"
  else
    echo "[boot] 远端关卡库拉取异常(code=$PULL)，本次仅用镜像种子本地启动，不回写对象存储"
  fi
fi

# 3) 只有显式打开开关（LEVELS_SEED_FORCE=1）时，才用镜像种子覆盖远端。
#    这是留给“整库换种子”的人工开关，日常重新部署绝不自动覆盖。
if [ "${LEVELS_SEED_FORCE:-0}" = "1" ] && [ -f "$SEED" ]; then
  cp "$SEED" "$LEVELS_FILE"
  printf '%s' "${LEVELS_SEED_VERSION:-1}" > "$VERSION_FILE"
  if [ "$HAVE_SYNC" = "1" ]; then
    node "$SYNC" seed || echo "[sync] seed push skip"
  fi
fi

exec node /opt/application/server/server.js
