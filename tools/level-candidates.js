const market = require('../server/src/market');

const CANDIDATES = [
  { code: '600519', start: '2021-02-22', end: '2021-02-26' },
  { code: '000001', start: '2022-03-07', end: '2022-03-11' },
  { code: '300750', start: '2023-04-24', end: '2023-04-28' },
  { code: '601318', start: '2024-09-23', end: '2024-09-27' },
  { code: '600036', start: '2020-03-09', end: '2020-03-13' },
  { code: '002594', start: '2021-01-25', end: '2021-01-29' }
];

(async () => {
  for (const c of CANDIDATES) {
    try {
      const r = await market.preview({ ...c, before: 20, frames: 5 });
      console.log(JSON.stringify({
        ...c,
        name: r.stockName,
        suggestedName: r.suggestedName,
        suggestedPattern: r.suggestedPattern,
        play: r.play.map(x => `${x.date} ${x.open}/${x.close}`),
        ret: ((r.play[4].close - r.play[0].open) / r.play[0].open * 100).toFixed(2)
      }));
    } catch (e) {
      console.log(JSON.stringify({ ...c, error: e.message }));
    }
  }
})();
