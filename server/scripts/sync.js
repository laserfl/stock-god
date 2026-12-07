'use strict';
// 启动前同步：从对象存储拉回关卡库和账号库；远端没有时把本地种子推上去。
// 由 run.sh 在 node 启动前调用，失败不阻断启动。

const path = require('path');
const fs = require('fs');
const tos = require('../src/tos');

const dataDir = process.env.DATA_DIR || '/data';
const levelsFile = process.env.LEVELS_FILE || path.join(dataDir, 'levels.json');
const dbFile = path.join(dataDir, 'db.json');

async function main() {
  if (!tos.config()) {
    console.log('[sync] TOS 未配置，使用本地文件');
    return;
  }

  // 换了新种子（run.sh 里刚播种过）：以镜像里的关卡库为准，推上去覆盖桶里的旧版，
  // 不然启动前会把旧关卡库拉回来，等于白发布。
  if (process.env.LEVELS_SEED_FRESH === '1' && fs.existsSync(levelsFile)) {
    const up = await tos.putFile(levelsFile, 'levels.json');
    console.log('[sync] 新种子 levels.json 已覆盖对象存储', up.ok ? 'ok' : up.reason);
  } else {
    const levels = await tos.pullTo(levelsFile, 'levels.json');
    if (levels.ok) console.log('[sync] levels.json 已拉取', levels.bytes, 'bytes');
    else console.log('[sync] levels.json', levels.reason);

    // 第一次部署：远端还没有，把镜像里的种子关卡传上去，之后就以桶里为准。
    if (!levels.ok && levels.reason === 'missing' && fs.existsSync(levelsFile)) {
      const r = await tos.putFile(levelsFile, 'levels.json');
      console.log('[sync] 首次播种 levels.json 到对象存储', r.ok ? 'ok' : r.reason);
    }
  }

  const db = await tos.pullTo(dbFile, 'db.json');
  if (db.ok) console.log('[sync] db.json 已拉取', db.bytes, 'bytes');
  else console.log('[sync] db.json', db.reason);
}

main().then(() => process.exit(0)).catch((e) => {
  console.error('[sync] 失败，继续用本地数据启动:', e.message);
  process.exit(0);
});
