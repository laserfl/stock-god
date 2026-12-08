'use strict';
// 启动前同步，由 run.sh 在 node 启动前调用。
// 用法：
//   node scripts/sync.js pull   → 从对象存储拉关卡库 + 账号库（启动时先调这个）
//   node scripts/sync.js seed   → 把本地关卡库推上去（只在首次播种 / 人工换种子时用）
// 远端有不代表能覆盖：后台改过的关卡库是唯一事实来源。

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

  const mode = process.argv[2] === 'seed' ? 'seed' : 'pull';

  if (mode === 'seed') {
    if (fs.existsSync(levelsFile)) {
      const up = await tos.putFile(levelsFile, 'levels.json');
      console.log('[sync] 本地关卡库已推送', up.ok ? 'ok' : up.reason);
    } else {
      console.log('[sync] 本地没有关卡库，跳过推送');
    }
  } else {
    const levels = await tos.pullTo(levelsFile, 'levels.json');
    if (levels.ok) console.log('[sync] levels.json 已拉取', levels.bytes, 'bytes');
    else console.log('[sync] levels.json', levels.reason);
  }

  // 账号库始终以远端为准（远端没有时会保留本地文件）
  const db = await tos.pullTo(dbFile, 'db.json');
  if (db.ok) console.log('[sync] db.json 已拉取', db.bytes, 'bytes');
  else console.log('[sync] db.json', db.reason);
}

main().then(() => process.exit(0)).catch((e) => {
  console.error('[sync] 失败，继续用本地数据启动:', e.message);
  process.exit(0);
});
