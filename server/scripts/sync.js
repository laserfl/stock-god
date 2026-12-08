'use strict';
// 启动前同步，由 run.sh 在 node 启动前调用。
// 用法：
//   node scripts/sync.js pull   → 从对象存储拉关卡库 + 账号库（启动时先调这个）
//   node scripts/sync.js seed   → 把本地关卡库推上去（只在远端确实为空时播种）
//
// 退出码（run.sh 靠它决定能不能播种，别乱推）：
//   0 = 拉取成功（本地文件已就位）
//   2 = 远端根本没有这个对象（首次部署，可以播种）
//   1 = 网络/权限等异常（本地可能没有库，但绝不能拿镜像种子覆盖远端）
const path = require('path');
const fs = require('fs');
const tos = require('../src/tos');

const dataDir = process.env.DATA_DIR || '/data';
const levelsFile = process.env.LEVELS_FILE || path.join(dataDir, 'levels.json');
const dbFile = path.join(dataDir, 'db.json');

async function main() {
  if (!tos.config()) {
    console.log('[sync] TOS 未配置，使用本地文件');
    return 0;
  }

  const mode = process.argv[2] === 'seed' ? 'seed' : 'pull';

  if (mode === 'seed') {
    if (fs.existsSync(levelsFile)) {
      const up = await tos.putFile(levelsFile, 'levels.json');
      console.log('[sync] 本地关卡库已推送', up.ok ? 'ok' : up.reason);
    } else {
      console.log('[sync] 本地没有关卡库，跳过推送');
    }
    return 0;
  }

  let code = 0;
  const levels = await tos.pullTo(levelsFile, 'levels.json');
  if (levels.ok) {
    // 拉下来还得是能用的库：解析失败就直接删掉，按“拉取异常”处理，
    // 免得带着坏文件启动，更免得把它当成远端最新库回写。
    let usable = false;
    try {
      const arr = JSON.parse(fs.readFileSync(levelsFile, 'utf8'));
      usable = Array.isArray(arr) && arr.length > 0;
    } catch (e) { usable = false; }
    if (usable) {
      console.log('[sync] levels.json 已拉取', levels.bytes, 'bytes');
    } else {
      try { fs.unlinkSync(levelsFile); } catch (e) {}
      console.log('[sync] levels.json 内容不可用（不是合法关卡数组），已丢弃');
      code = 1;
    }
  } else if (levels.reason === 'missing') {
    console.log('[sync] levels.json 远端为空（首次部署）');
    code = 2;
  } else {
    console.log('[sync] levels.json 拉取失败:', levels.reason);
    code = 1;
  }

  // 账号库始终以远端为准（远端没有时会保留本地文件）
  const db = await tos.pullTo(dbFile, 'db.json');
  if (db.ok) console.log('[sync] db.json 已拉取', db.bytes, 'bytes');
  else console.log('[sync] db.json', db.reason);

  return code;
}

main().then((code) => process.exit(code)).catch((e) => {
  console.error('[sync] 异常，交给启动脚本兜底:', e.message);
  process.exit(1);
});
