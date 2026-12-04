const path = require('path');
const market = require('../server/src/market');
const { Store } = require('../server/src/store');

const DATA_DIR = path.join(__dirname, '..', 'server', 'data');
const LEVELS_FILE = path.join(DATA_DIR, 'levels.json');

const SPECS = [
  {
    id: 'L002',
    code: '600519',
    start: '2021-02-22',
    end: '2021-02-26',
    name: '高台跳水',
    note: '高位连续放量下杀，反弹高点不断降低，弱势明显。'
  },
  {
    id: 'L003',
    code: '000001',
    start: '2022-03-07',
    end: '2022-03-11',
    name: '宽幅震荡',
    note: '上下影线放大，多空反复拉锯，方向尚未选择。'
  },
  {
    id: 'L004',
    code: '601318',
    start: '2024-09-23',
    end: '2024-09-27',
    name: '阶梯上行',
    note: '低点逐级抬高，放量突破后连续走强。'
  },
  {
    id: 'L005',
    code: '600036',
    start: '2020-03-09',
    end: '2020-03-13',
    name: '阴跌不止',
    note: '重心连续下移，反弹力度偏弱，空头占据主动。'
  }
];

(async () => {
  const store = new Store({ dataDir: DATA_DIR, levelsFile: LEVELS_FILE }).init();
  for (const s of SPECS) {
    if (store.getLevel(s.id)) {
      console.log(`[SKIP] ${s.id} 已存在`);
      continue;
    }
    const preview = await market.preview({
      code: s.code,
      start: s.start,
      end: s.end,
      before: 20,
      frames: 5,
      dataDir: DATA_DIR
    });
    const level = market.buildLevel({
      id: s.id,
      name: s.name,
      pattern: preview.suggestedPattern,
      note: s.note,
      preview,
      before: 20
    });
    store.upsertLevel(level);
    console.log(`[ADD] ${s.id} ${s.name} ${preview.symbol} ${preview.start}~${preview.end} ${preview.play.length} 帧`);
  }
  console.log(`[TOTAL] ${store.levels.length} 关`);
})();
