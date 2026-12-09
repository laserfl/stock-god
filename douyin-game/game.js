/**
 * 牛熊闯关 · 抖音原生小游戏
 * 设计分辨率按手机逻辑像素绘制；真机 Canvas 用 dpr 放大。
 * 依赖：抖音小游戏基础库 tt.createCanvas / tt.login / tt.request / tt.onTouchStart
 */
const CONFIG = require('./config');
const IND = require('./indicators');

const canvas = tt.createCanvas();
const ctx = canvas.getContext('2d');
const sys = tt.getSystemInfoSync();

// 侧边栏复访：必须在 game.js 运行阶段同步监听 onShow。
const SIDEBAR_SCENES = ['021036', '101036', '181036', '261036'];
let game = null;
let latestShow = null;

function isSidebarLaunch(op) {
  if (!op) return false;
  if (op.location === 'sidebar_card') return true;
  return SIDEBAR_SCENES.indexOf(String(op.scene || '')) >= 0;
}

// 独立成顶层函数，确保审核预检能直接识别 tt.navigateToScene 调用。
function navigateToSidebarScene(onFail) {
  tt.navigateToScene({ scene: 'sidebar', success: function () {}, fail: onFail });
}

tt.onShow(op => {
  latestShow = op || {};
  if (game && game.onAppShow) game.onAppShow(latestShow);
});

// 切到后台/退出游戏：已经做过决策的进行中对局自动结算，避免“白打一局”
if (typeof tt.onHide === 'function') {
  tt.onHide(() => {
    if (game && game.onAppHide) game.onAppHide();
  });
}

const C = {
  bg0: '#241150', bg1: '#4a2a8c', card: 'rgba(52,34,108,.94)', card2: '#2a1b5c',
  line: 'rgba(255,255,255,.22)', text: '#fff8f0', muted: '#cfc2ef', dim: '#9b8cc7',
  red: '#ff5c7a', green: '#37dda2', gold: '#ffd84d', blue: '#7ad7ff',
  white: '#ffffff', pink: '#ff8ac7', purple: '#8b5cf6', orange: '#ff9a4d',
  ink: '#20123f', mint: '#bfffe6'
};

// ===== 视觉方案（0.9.9 提供 5 版供选择，选定后统一铺开） =====
const STYLES_LEGACY = [
  {
    id: 1, key: 'neon', name: '霓虹终端',
    text: '#dbe9f7', muted: 'rgba(219,233,247,.55)', accent: '#40e0ff',
    title: { fillTop: '#f2feff', fillBottom: '#35d6f5', stroke: 3.0, strokeColor: 'rgba(2,14,24,.92)' },
    bar: { top: 'rgba(16,40,60,.92)', bottom: 'rgba(6,18,30,.94)', stroke: 'rgba(64,224,255,.30)' },
    card: {
      r: 12, edge: 0, gloss: false, lw: 1.4,
      fill: { done: ['#0c1a2a', '#07121e'], cur: ['#0e2833', '#081820'], locked: ['rgba(255,255,255,.035)', 'rgba(255,255,255,.015)'] },
      stroke: { done: 'rgba(64,224,255,.30)', cur: 'rgba(64,224,255,.95)', locked: 'rgba(255,255,255,.10)' },
      nameCol: { done: '#dbe9f7', cur: '#eafeff', locked: 'rgba(219,233,247,.32)' },
      chip: { mode: 'bracket', col: { done: '#5fe6ff', cur: '#7ff4ff', locked: 'rgba(255,255,255,.32)' } },
      glow: { done: 0, cur: 14 }
    },
    num: {
      family: '"Arial Narrow",Impact,"PingFang SC",sans-serif', weight: 300, skew: -0.06,
      fill: { done: ['#c8f8ff', '#25a8c8'], cur: ['#ffffff', '#6fecff'], locked: ['#4d636f', '#33434d'] },
      stroke: 0, glow: 'rgba(64,224,255,.9)', glowBlur: 12
    },
    btn: { style: 'ghost', r: 9, edge: 0, top: 'rgba(64,224,255,.14)', bottom: 'rgba(64,224,255,.03)', strokeColor: 'rgba(64,224,255,.72)', color: '#cdf8ff', lw: 1.4, gloss: false }
  },
  {
    id: 2, key: 'candy', name: '糖果街机',
    text: '#fffdf6', muted: 'rgba(255,253,246,.62)', accent: '#ffd166',
    title: { fillTop: '#ffffff', fillBottom: '#ffd166', stroke: 7, strokeColor: 'rgba(28,10,4,.85)' },
    bar: { top: 'rgba(38,22,52,.92)', bottom: 'rgba(22,12,32,.96)', stroke: 'rgba(255,209,102,.55)' },
    card: {
      r: 20, edge: 6, gloss: true, lw: 2.4,
      fill: { done: ['#3b6ea8', '#1d3d63'], cur: ['#ffd76e', '#f08f1e'], locked: ['#3a4356', '#222a38'] },
      stroke: { done: 'rgba(255,255,255,.75)', cur: '#ffffff', locked: 'rgba(255,255,255,.22)' },
      nameCol: { done: '#ffffff', cur: '#3a1d00', locked: 'rgba(255,255,255,.45)' },
      chip: { mode: 'candy', bg: { done: 'rgba(255,255,255,.22)', cur: 'rgba(70,32,0,.85)', locked: 'rgba(255,255,255,.12)' }, col: { done: '#ffffff', cur: '#ffe9a8', locked: 'rgba(255,255,255,.5)' } },
      glow: { done: 0, cur: 16 }
    },
    num: {
      family: '"Arial Black","Arial Bold",Impact,sans-serif', weight: 900, skew: -0.14,
      fill: { done: ['#fffdf0', '#ffd95f'], cur: ['#7a4700', '#5f3600'], locked: ['#6d7686', '#4a525f'] },
      stroke: 5.5, strokeCol: { done: 'rgba(9,18,32,.85)', cur: 'rgba(255,250,232,.8)', locked: 'rgba(20,26,36,.5)' }, glowBlur: 6
    },
    btn: { style: 'solid', r: 16, edge: 6, top: '#ffd76e', bottom: '#ef9a1c', color: '#3a1d00', strokeColor: 'rgba(255,255,255,.9)', lw: 2, gloss: true }
  },
  {
    id: 3, key: 'metal', name: '军用 HUD',
    text: '#e8e3d6', muted: 'rgba(232,227,214,.5)', accent: '#ffb02e',
    title: { fillTop: '#f6f1e4', fillBottom: '#ffb02e', stroke: 2.6, strokeColor: 'rgba(10,10,12,.9)' },
    bar: { top: 'rgba(38,40,46,.96)', bottom: 'rgba(24,26,30,.98)', stroke: 'rgba(255,176,46,.35)' },
    card: {
      r: 3, edge: 0, gloss: false, lw: 1.2,
      fill: { done: ['#2c3138', '#1d2126'], cur: ['#3a3529', '#221f18'], locked: ['#1a1d21', '#141619'] },
      stroke: { done: 'rgba(150,160,172,.42)', cur: '#ffb02e', locked: 'rgba(120,130,142,.20)' },
      nameCol: { done: '#e8e3d6', cur: '#ffe6b8', locked: 'rgba(232,227,214,.30)' },
      chip: { mode: 'tag', col: { done: '#c9a86a', cur: '#ffb02e', locked: 'rgba(232,227,214,.3)' } },
      glow: { done: 0, cur: 10 }
    },
    num: {
      family: '"Arial Black",Impact,"PingFang SC",sans-serif', weight: 900, skew: 0,
      fill: { done: ['#d9d2c1', '#8e8676'], cur: ['#ffd98a', '#e08c14'], locked: ['#55595f', '#3a3e44'] },
      stroke: 0, glowBlur: 0
    },
    btn: { style: 'metal', r: 3, edge: 3, top: '#3a4047', bottom: '#22262b', color: '#ffd98a', strokeColor: 'rgba(255,176,46,.55)', lw: 1.3, gloss: false }
  },
  {
    id: 4, key: 'ink', name: '水墨朱砂',
    text: '#2b2620', muted: 'rgba(43,38,32,.55)', accent: '#c1402c',
    title: { fillTop: '#241d17', fillBottom: '#8c3a28', stroke: 1.6, strokeColor: 'rgba(248,242,229,.85)' },
    bar: { top: 'rgba(250,245,234,.96)', bottom: 'rgba(240,232,216,.98)', stroke: 'rgba(43,38,32,.25)' },
    card: {
      r: 6, edge: 0, gloss: false, lw: 1.4,
      fill: { done: ['#f6efe0', '#e8dfcb'], cur: ['#fdf7ea', '#f4e8cf'], locked: ['rgba(43,38,32,.05)', 'rgba(43,38,32,.03)'] },
      stroke: { done: 'rgba(43,38,32,.32)', cur: '#c1402c', locked: 'rgba(43,38,32,.16)' },
      nameCol: { done: '#2b2620', cur: '#8f2c1c', locked: 'rgba(43,38,32,.32)' },
      chip: { mode: 'seal', bg: { done: 'rgba(43,38,32,.08)', cur: '#c1402c', locked: 'rgba(43,38,32,.06)' }, col: { done: '#5a4a33', cur: '#fdf7ea', locked: 'rgba(43,38,32,.35)' } },
      glow: { done: 0, cur: 8 }
    },
    num: {
      family: '"Songti SC",STSong,"KaiTi","PingFang SC",serif', weight: 700, skew: 0,
      fill: { done: ['#3b332a', '#6b5c46'], cur: ['#a3301c', '#c1402c'], locked: ['#a99c86', '#8f8571'] },
      stroke: 0, glowBlur: 0
    },
    btn: { style: 'paper', r: 6, edge: 0, top: '#fdf7ea', bottom: '#ece2cd', color: '#7a2a1c', strokeColor: 'rgba(43,38,32,.35)', lw: 1.4, gloss: false }
  },
  {
    id: 5, key: 'glass', name: '玻璃极简',
    text: 'rgba(255,255,255,.95)', muted: 'rgba(255,255,255,.48)', accent: '#8ff0d0',
    title: { fillTop: '#ffffff', fillBottom: 'rgba(255,255,255,.72)', stroke: 2.2, strokeColor: 'rgba(6,20,26,.55)' },
    bar: { top: 'rgba(255,255,255,.10)', bottom: 'rgba(255,255,255,.05)', stroke: 'rgba(255,255,255,.20)' },
    card: {
      r: 24, edge: 0, gloss: false, lw: 1.1,
      fill: { done: ['rgba(255,255,255,.10)', 'rgba(255,255,255,.05)'], cur: ['rgba(143,240,208,.20)', 'rgba(143,240,208,.08)'], locked: ['rgba(255,255,255,.04)', 'rgba(255,255,255,.02)'] },
      stroke: { done: 'rgba(255,255,255,.22)', cur: 'rgba(143,240,208,.85)', locked: 'rgba(255,255,255,.10)' },
      nameCol: { done: 'rgba(255,255,255,.92)', cur: '#ffffff', locked: 'rgba(255,255,255,.35)' },
      chip: { mode: 'text', col: { done: 'rgba(255,255,255,.6)', cur: '#8ff0d0', locked: 'rgba(255,255,255,.3)' } },
      glow: { done: 0, cur: 18 }
    },
    num: {
      family: '"Helvetica Neue",Arial,"PingFang SC",sans-serif', weight: 200, skew: 0,
      fill: { done: ['#ffffff', 'rgba(255,255,255,.55)'], cur: ['#ffffff', '#8ff0d0'], locked: ['rgba(255,255,255,.22)', 'rgba(255,255,255,.12)'] },
      stroke: 0, glowBlur: 0
    },
    btn: { style: 'glass', r: 18, edge: 0, top: 'rgba(255,255,255,.14)', bottom: 'rgba(255,255,255,.06)', color: 'rgba(255,255,255,.92)', strokeColor: 'rgba(255,255,255,.14)', lw: 1.2, gloss: false }
  }
];

// ===== 0.9.9 小清新 × 游戏感 × 投资味：5 套（背景为虚化实拍素材） =====
const SANS = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
const STYLES = [
  {
    id: 1, key: 'mint', name: '薄荷奶绿', tagline: '清爽治愈 · 新手友好',
    light: true,
    text: '#21433D', muted: 'rgba(14,110,88,.62)', accent: '#25BE94', deep: '#0E7A61', hdr: ['#0A5B49', '#2CC59A'],
    onAccent: '#ffffff', accentText: '#0E7A61',
    bg: { img: 'bg1', scrim: 'rgba\(255,255,255,\.34\)', tint: 'rgba(196,255,238,.08)', bottom: 'rgba(255,255,255,.46)' },
    title: { fillTop: '#ffffff', fillBottom: '#1FBF95', stroke: 2.2, strokeColor: 'rgba(10,62,52,.55)', family: '"PingFang SC","Microsoft YaHei",sans-serif', weight: 900 },
    bar: { top: 'rgba(255,255,255,.92)', bottom: 'rgba(255,255,255,.70)', stroke: 'rgba(255,255,255,.98)', r: 20 },
    card: {
      r: 18, edge: 0, gloss: false, lw: 2, shadow: 'rgba(16,80,64,.18)',
      fill: { done: ['rgba(255,255,255,.99)', 'rgba(255,255,255,.93)'], cur: ['#F0FFF9', '#C4F2E0'], locked: ['rgba(255,255,255,.66)', 'rgba(255,255,255,.48)'] },
      stroke: { done: 'rgba(255,255,255,.95)', cur: '#25BE94', locked: 'rgba(255,255,255,.60)' },
      nameCol: { done: '#21433D', cur: '#0E5E4B', locked: 'rgba(33,67,61,.34)' },
      chip: { mode: 'candy', bg: { done: 'rgba(37,190,148,.14)', cur: '#25BE94', locked: 'rgba(33,67,61,.07)' }, col: { done: '#0E7A61', cur: '#ffffff', locked: 'rgba(33,67,61,.34)' } },
      glow: { done: 0, cur: 10 }
    },
    num: { family: '"Arial Black","Arial Rounded MT Bold","PingFang SC",sans-serif', weight: 900, skew: -0.12, fill: { done: ['#5CE0BB', '#12A183'], cur: ['#0F7C63', '#0B5A48'], locked: ['#C6D3CF', '#A2B1AD'] }, stroke: 0, glow: null, glowBlur: 0 },
    btn: { top: '#FFFFFF', bottom: '#E3F7EF', color: '#0E7A61', strokeColor: 'rgba(37,190,148,.55)', r: 16, edge: 0, gloss: true },
    star: { on: '#FFB43C', off: 'rgba(33,67,61,.16)' },
    tools: [
      { f1: '#FFFFFF', f2: '#D8F4EA', col: '#0E7A61', stroke: 'rgba(37,190,148,.45)' },
      { f1: '#FFFFFF', f2: '#FFE3EC', col: '#D9335F', stroke: 'rgba(217,51,95,.30)' },
      { f1: '#FFFFFF', f2: '#DDEBFF', col: '#2B6CB0', stroke: 'rgba(43,108,176,.28)' }
    ]
  },
  {
    id: 2, key: 'peach', name: '蜜桃气泡', tagline: '暖甜活泼 · 女生最爱',
    light: true,
    text: '#4B332C', muted: 'rgba(168,62,34,.60)', accent: '#FF9C7A', deep: '#D95F3D', hdr: ['#A83E22', '#FF8F66'],
    onAccent: '#ffffff', accentText: '#C9502F',
    bg: { img: 'bg2', scrim: 'rgba\(255,246,240,\.36\)', tint: 'rgba(255,220,205,.09)', bottom: 'rgba(255,248,244,.48)' },
    title: { fillTop: '#ffffff', fillBottom: '#FF8E6A', stroke: 2.2, strokeColor: 'rgba(92,40,24,.50)', family: '"PingFang SC","Microsoft YaHei",sans-serif', weight: 900 },
    bar: { top: 'rgba(255,255,255,.92)', bottom: 'rgba(255,255,255,.70)', stroke: 'rgba(255,255,255,.98)', r: 20 },
    card: {
      r: 20, edge: 0, gloss: false, lw: 2, shadow: 'rgba(120,60,40,.16)',
      fill: { done: ['rgba(255,255,255,.99)', 'rgba(255,255,255,.93)'], cur: ['#FFF6F0', '#FFD9C7'], locked: ['rgba(255,255,255,.66)', 'rgba(255,255,255,.48)'] },
      stroke: { done: 'rgba(255,255,255,.95)', cur: '#FF9C7A', locked: 'rgba(255,255,255,.60)' },
      nameCol: { done: '#4B332C', cur: '#8A3A20', locked: 'rgba(75,51,44,.34)' },
      chip: { mode: 'candy', bg: { done: 'rgba(255,156,122,.16)', cur: '#FF9C7A', locked: 'rgba(75,51,44,.07)' }, col: { done: '#C9502F', cur: '#ffffff', locked: 'rgba(75,51,44,.34)' } },
      glow: { done: 0, cur: 10 }
    },
    num: { family: '"Arial Black","Arial Rounded MT Bold","PingFang SC",sans-serif', weight: 900, skew: -0.12, fill: { done: ['#FFB79C', '#EE7A50'], cur: ['#C9502F', '#9C3A1F'], locked: ['#DCC8C1', '#BFA9A2'] }, stroke: 0, glow: null, glowBlur: 0 },
    btn: { top: '#FFFFFF', bottom: '#FFE7DB', color: '#C9502F', strokeColor: 'rgba(255,156,122,.55)', r: 18, edge: 0, gloss: true },
    star: { on: '#FFB43C', off: 'rgba(75,51,44,.16)' },
    tools: [
      { f1: '#FFFFFF', f2: '#FFE4DC', col: '#C9502F', stroke: 'rgba(255,156,122,.45)' },
      { f1: '#FFFFFF', f2: '#FFE3EC', col: '#D9335F', stroke: 'rgba(217,51,95,.30)' },
      { f1: '#FFFFFF', f2: '#DDEBFF', col: '#2B6CB0', stroke: 'rgba(43,108,176,.28)' }
    ],
    line: 'rgba(140,80,60,.12)', chip: 'rgba(255,248,244,.92)',
    logo: { tile: ['#FFD3B4', '#FF9C7A', '#E2603F'], line: '#5A3026', ink: '#4B241B', ear: '#FFD7C2', hornA: '#2EC49D', hornB: '#FF7A5C' },
    chart: {
      panel: 'rgba(255,255,255,.99)', stroke: 'rgba(232,64,44,.30)',
      head: 'rgba(247,247,249,.94)', headText: 'rgba(120,78,62,.85)',
      axis: 'rgba(146,102,84,.80)', grid: 'rgba(140,92,72,.12)',
      plot: 'rgba(255,246,241,.96)', pane: 'rgba(247,248,250,.94)',
      dim: 'rgba(150,108,90,.75)', line: 'rgba(232,64,44,.24)',
      ma5: '#E09A2E', ma10: '#4C86CE', ma20: '#A25FC8',
      ma30: '#1B9C8B', ma60: '#E5853C', ma120: '#7B8794',
      up: '#E0574F', down: '#2FA36B',
      tag: 'rgba(255,196,120,.95)', tagInk: '#5A3212',
      box: 'rgba(255,255,255,.97)', boxText: '#5B3B2E'
    }
  },
  {
    id: 3, key: 'sky', name: '天青纸飞', tagline: '通透干净 · 少年感',
    light: true,
    text: '#22404F', muted: 'rgba(26,79,128,.60)', accent: '#5AB6F0', deep: '#1F73B8', hdr: ['#1A4F80', '#4FA6E8'],
    onAccent: '#ffffff', accentText: '#1B68A8',
    bg: { img: 'bg3', scrim: 'rgba(250,253,255,.34)', tint: 'rgba(198,232,255,.18)', bottom: 'rgba(255,255,255,.46)' },
    title: { fillTop: '#ffffff', fillBottom: '#4FA9E8', stroke: 2.2, strokeColor: 'rgba(12,48,74,.52)', family: '"PingFang SC","Microsoft YaHei",sans-serif', weight: 900 },
    bar: { top: 'rgba(255,255,255,.92)', bottom: 'rgba(255,255,255,.70)', stroke: 'rgba(255,255,255,.98)', r: 18 },
    card: {
      r: 16, edge: 0, gloss: false, lw: 2, shadow: 'rgba(30,80,120,.16)',
      fill: { done: ['rgba(255,255,255,.99)', 'rgba(255,255,255,.93)'], cur: ['#F4FAFF', '#CFE9FB'], locked: ['rgba(255,255,255,.66)', 'rgba(255,255,255,.48)'] },
      stroke: { done: 'rgba(255,255,255,.95)', cur: '#5AB6F0', locked: 'rgba(255,255,255,.60)' },
      nameCol: { done: '#22404F', cur: '#12496F', locked: 'rgba(34,64,79,.34)' },
      chip: { mode: 'candy', bg: { done: 'rgba(90,182,240,.16)', cur: '#5AB6F0', locked: 'rgba(34,64,79,.07)' }, col: { done: '#1B68A8', cur: '#ffffff', locked: 'rgba(34,64,79,.34)' } },
      glow: { done: 0, cur: 10 }
    },
    num: { family: '"Arial Black","Arial Rounded MT Bold","PingFang SC",sans-serif', weight: 900, skew: -0.08, fill: { done: ['#8FD3F7', '#3C93D6'], cur: ['#1D6BAA', '#12507F'], locked: ['#C3D3DD', '#A2B4BF'] }, stroke: 0, glow: null, glowBlur: 0 },
    btn: { top: '#FFFFFF', bottom: '#DDEEFB', color: '#1B68A8', strokeColor: 'rgba(90,182,240,.55)', r: 16, edge: 0, gloss: true },
    star: { on: '#FFB43C', off: 'rgba(34,64,79,.16)' },
    tools: [
      { f1: '#FFFFFF', f2: '#DCEEFB', col: '#1B68A8', stroke: 'rgba(90,182,240,.45)' },
      { f1: '#FFFFFF', f2: '#FFE3EC', col: '#D9335F', stroke: 'rgba(217,51,95,.30)' },
      { f1: '#FFFFFF', f2: '#E3F0FF', col: '#2B6CB0', stroke: 'rgba(43,108,176,.28)' }
    ]
  },
  {
    id: 4, key: 'lemon', name: '柠檬奶油', tagline: '明亮金币感 · 招财',
    light: true,
    text: '#4B3B18', muted: 'rgba(138,90,5,.60)', accent: '#FFC53D', deep: '#C98A00', hdr: ['#8A5A05', '#F0AE12'],
    onAccent: '#4A3200', accentText: '#B87C00',
    bg: { img: 'bg4', scrim: 'rgba(255,252,240,.34)', tint: 'rgba(255,240,180,.09)', bottom: 'rgba(255,252,242,.48)' },
    title: { fillTop: '#ffffff', fillBottom: '#FFC53D', stroke: 2.2, strokeColor: 'rgba(84,60,6,.55)', family: '"PingFang SC","Microsoft YaHei",sans-serif', weight: 900 },
    bar: { top: 'rgba(255,255,255,.92)', bottom: 'rgba(255,255,255,.70)', stroke: 'rgba(255,255,255,.98)', r: 20 },
    card: {
      r: 18, edge: 0, gloss: false, lw: 2, shadow: 'rgba(120,90,20,.16)',
      fill: { done: ['rgba(255,255,255,.99)', 'rgba(255,255,255,.93)'], cur: ['#FFFCF2', '#FFEFC2'], locked: ['rgba(255,255,255,.66)', 'rgba(255,255,255,.48)'] },
      stroke: { done: 'rgba(255,255,255,.95)', cur: '#F5B82E', locked: 'rgba(255,255,255,.60)' },
      nameCol: { done: '#4B3B18', cur: '#7A5600', locked: 'rgba(75,59,24,.34)' },
      chip: { mode: 'candy', bg: { done: 'rgba(255,197,61,.22)', cur: '#FFC53D', locked: 'rgba(75,59,24,.07)' }, col: { done: '#9A6C00', cur: '#4A3200', locked: 'rgba(75,59,24,.34)' } },
      glow: { done: 0, cur: 10 }
    },
    num: { family: '"Arial Black","Arial Rounded MT Bold","PingFang SC",sans-serif', weight: 900, skew: -0.12, fill: { done: ['#FFD873', '#E3A81A'], cur: ['#B87C00', '#8A5C00'], locked: ['#DCD3BB', '#BFB69E'] }, stroke: 0, glow: null, glowBlur: 0 },
    btn: { top: '#FFFFFF', bottom: '#FFF0C9', color: '#8A5C00', strokeColor: 'rgba(255,197,61,.60)', r: 16, edge: 0, gloss: true },
    star: { on: '#FF9F2E', off: 'rgba(75,59,24,.16)' },
    tools: [
      { f1: '#FFFFFF', f2: '#FFF0C9', col: '#9A6C00', stroke: 'rgba(255,197,61,.50)' },
      { f1: '#FFFFFF', f2: '#FFE3EC', col: '#D9335F', stroke: 'rgba(217,51,95,.30)' },
      { f1: '#FFFFFF', f2: '#E3F0FF', col: '#2B6CB0', stroke: 'rgba(43,108,176,.28)' }
    ]
  },
  {
    id: 5, key: 'salt', name: '海盐气泡', tagline: '清凉科技 · 高级感',
    light: true,
    text: '#1F3D46', muted: 'rgba(10,84,92,.60)', accent: '#37C9BE', deep: '#12796F', hdr: ['#0A545C', '#31C0C4'],
    onAccent: '#ffffff', accentText: '#0E6B62',
    bg: { img: 'bg5', scrim: 'rgba(248,253,254,.30)', tint: 'rgba(190,240,246,.18)', bottom: 'rgba(255,255,255,.44)' },
    title: { fillTop: '#ffffff', fillBottom: '#37C9BE', stroke: 2.2, strokeColor: 'rgba(8,56,60,.55)', family: '"PingFang SC","Microsoft YaHei",sans-serif', weight: 900 },
    bar: { top: 'rgba(255,255,255,.86)', bottom: 'rgba(255,255,255,.62)', stroke: 'rgba(255,255,255,.95)', r: 14 },
    card: {
      r: 14, edge: 0, gloss: false, lw: 1.6, shadow: 'rgba(12,70,76,.18)',
      fill: { done: ['rgba(255,255,255,.92)', 'rgba(255,255,255,.80)'], cur: ['#EFFFFD', '#B9F0EA'], locked: ['rgba(255,255,255,.52)', 'rgba(255,255,255,.38)'] },
      stroke: { done: 'rgba(255,255,255,.85)', cur: '#37C9BE', locked: 'rgba(255,255,255,.55)' },
      nameCol: { done: '#1F3D46', cur: '#0B5B53', locked: 'rgba(31,61,70,.34)' },
      chip: { mode: 'candy', bg: { done: 'rgba(55,201,190,.14)', cur: '#37C9BE', locked: 'rgba(31,61,70,.06)' }, col: { done: '#0E6B62', cur: '#ffffff', locked: 'rgba(31,61,70,.34)' } },
      glow: { done: 0, cur: 12 }
    },
    num: { family: '"Helvetica Neue","Arial Black","PingFang SC",sans-serif', weight: 900, skew: 0, fill: { done: ['#8FE7DF', '#26A99D'], cur: ['#0E6B62', '#084E48'], locked: ['#C6D6D8', '#A6B6B8'] }, stroke: 0, glow: null, glowBlur: 0 },
    btn: { top: 'rgba(255,255,255,.92)', bottom: 'rgba(226,250,248,.86)', color: '#0B5B53', strokeColor: 'rgba(55,201,190,.50)', r: 14, edge: 0, gloss: true },
    star: { on: '#FFB43C', off: 'rgba(31,61,70,.16)' },
    tools: [
      { f1: 'rgba(255,255,255,.95)', f2: 'rgba(226,250,248,.85)', col: '#0B5B53', stroke: 'rgba(55,201,190,.45)' },
      { f1: 'rgba(255,255,255,.95)', f2: '#FFE3EC', col: '#D9335F', stroke: 'rgba(217,51,95,.30)' },
      { f1: 'rgba(255,255,255,.95)', f2: '#E3F0FF', col: '#2B6CB0', stroke: 'rgba(43,108,176,.28)' }
    ]
  },
  {
    // 0.9.10 用户改口：要红色调、亮色、男生向，不要粉。涨停红 = 正红 + 冷白 + 石墨字 + 金
    id: 6, key: 'flare', name: '涨停红', tagline: '热血涨停 · 冷白亮色',
    light: true,
    text: '#2E3138', muted: 'rgba(46,49,56,.56)', accent: '#E8402C', deep: '#A8200F', hdr: ['#8E1A0E', '#F1553C'],
    onAccent: '#ffffff', accentText: '#B6251A',
    title: { fillTop: '#ffffff', fillBottom: '#F1553C', stroke: 2.4, strokeColor: 'rgba(66,14,8,.55)', family: SANS, weight: 900 },
    bar: { top: 'rgba(255,255,255,.94)', bottom: 'rgba(255,255,255,.74)', stroke: 'rgba(255,255,255,.98)', r: 20 },
    bg: { img: 'bg7', scrim: 'rgba(250,251,253,.26)', tint: 'rgba(255,232,226,.14)', bottom: 'rgba(252,253,255,.99)', base: ['#FDFDFE', '#EFF2F6'], grid: 'rgba(58,64,72,.05)', wave: 'rgba(232,64,44,.13)' },
    card: {
      r: 18, edge: 0, gloss: false, lw: 2, shadow: 'rgba(96,32,22,.16)',
      fill: { done: ['rgba(255,255,255,.99)', 'rgba(255,255,255,.93)'], cur: ['#FFF8F6', '#FFD7CD'], locked: ['rgba(255,255,255,.66)', 'rgba(255,255,255,.48)'] },
      stroke: { done: 'rgba(255,255,255,.95)', cur: '#E8402C', locked: 'rgba(255,255,255,.60)' },
      nameCol: { done: '#2E3138', cur: '#9C1E12', locked: 'rgba(46,49,56,.34)' },
      chip: { mode: 'candy', bg: { done: 'rgba(232,64,44,.13)', cur: '#E8402C', locked: 'rgba(46,49,56,.07)' }, col: { done: '#B6251A', cur: '#ffffff', locked: 'rgba(46,49,56,.34)' } },
      glow: { done: 0, cur: 10 }
    },
    num: { family: '"Arial Black","Arial Rounded MT Bold","PingFang SC",sans-serif', weight: 900, skew: -0.12, fill: { done: ['#FF9A86', '#D63824'], cur: ['#9C1E12', '#6B0F07'], locked: ['#D2CECC', '#B0ACAA'] }, stroke: 0, glow: null, glowBlur: 0 },
    btn: { top: '#FFFFFF', bottom: '#FCE6E1', color: '#B6251A', strokeColor: 'rgba(232,64,44,.55)', r: 18, edge: 0, gloss: true },
    star: { on: '#F5A623', off: 'rgba(46,49,56,.16)' },
    tools: [
      { f1: '#FFFFFF', f2: '#FFE4DC', col: '#B6251A', stroke: 'rgba(232,64,44,.45)' },
      { f1: '#FFFFFF', f2: '#E6F4FB', col: '#0F7BA6', stroke: 'rgba(15,123,166,.32)' },
      { f1: '#FFFFFF', f2: '#E9EEF6', col: '#33415C', stroke: 'rgba(51,65,92,.30)' }
    ],
    up: '#E5372A', down: '#2FA36B',
    line: 'rgba(90,86,84,.12)', chip: 'rgba(253,251,251,.94)',
    logo: { tile: ['#FF8E6E', '#EC3E2C', '#A81C10'], line: '#4E130C', ink: '#3E0E08', ear: '#FFD3C4', hornA: '#2EC49D', hornB: '#FFC24B' },
    chart: {
      panel: 'rgba(255,255,255,.99)', stroke: 'rgba(232,64,44,.22)',
      head: 'rgba(250,246,245,.94)', headText: 'rgba(70,64,62,.88)',
      axis: 'rgba(105,100,98,.78)', grid: 'rgba(90,86,84,.10)',
      plot: 'rgba(253,252,252,.97)', pane: 'rgba(248,247,247,.94)',
      dim: 'rgba(110,105,102,.75)', line: 'rgba(232,64,44,.22)',
      ma5: '#D98A16', ma10: '#2F6FBF', ma20: '#8E56C4',
      ma30: '#12897B', ma60: '#C96A20', ma120: '#6F7A85',
      up: '#E5372A', down: '#2FA36B',
      tag: 'rgba(255,196,120,.95)', tagInk: '#5A3212',
      box: 'rgba(255,255,255,.97)', boxText: '#3A3634'
    }
  }
];

function getStorage(key, fallback) {
  try {
    const v = tt.getStorageSync(key);
    return v === '' || v === undefined || v === null ? fallback : v;
  } catch (e) {
    return fallback;
  }
}

function setStorage(key, value) {
  try { tt.setStorageSync(key, value); } catch (e) {}
}

function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
function fmt(n, d) { return Number(n || 0).toFixed(d === undefined ? 2 : d); }
// 资产类数字自动换单位：万 / 亿 / 万亿，避免百万级数字把格子撑破
function fmtMoney(n) {
  const v = Number(n) || 0;
  const a = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (a >= 1e12) return sign + (a / 1e12).toFixed(2) + '万亿';
  if (a >= 1e8) return sign + (a / 1e8).toFixed(2) + '亿';
  if (a >= 1e4) return sign + (a / 1e4).toFixed(2) + '万';
  return sign + a.toFixed(2);
}
function localDayKey() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

class Game {
  constructor() {
    this.W = sys.windowWidth || 375;
    this.H = sys.windowHeight || 667;
    this.dpr = clamp(sys.pixelRatio || 1, 1, 3);
    canvas.width = Math.round(this.W * this.dpr);
    canvas.height = Math.round(this.H * this.dpr);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.token = getStorage('nz_token', '');
    this.cfg = { gameName: CONFIG.GAME_NAME, announcement: '' };
    this.levels = [];
    this.level = null;
    this.levelIndex = 0;
    this.state = null;
    this.busy = true;
    this.loadingText = '正在进入市场…';
    this.error = '';
    this.result = null;
    this.log = '正在连接服务器…';
    this.hit = {};
    this.sidebar = {
      available: false,
      checked: false,
      fromSidebar: false,
      show: false,
      busy: false,
      claimed: getStorage('nz_sidebar_claim_day', '') === localDayKey(),
      claimDay: getStorage('nz_sidebar_claim_day', ''),
      msg: ''
    };

    this.bgmOn = getStorage('nz_bgm_on', '1') !== '0';
    this.sfxOn = getStorage('nz_sfx_on', '1') !== '0';
    this.settings = false;
    this.bgm = null;
    this.audioStarted = false;
    this.sfx = { win: null, lose: null };
    this.recorder = null;
    this.recording = false;
    this.videoPath = '';
    this.videoPathAt = 0;
    this.pendingVideoShare = false;
    this.shareMsg = '';
    this.dialog = null;
    this.idleTip = false;
    this.idleTimer = null;
    this.idleHideTimer = null;
    this.scene = 'select';
    // 视觉方案：1 薄荷奶绿 / 2 蜜桃气泡 / 3 天青纸飞 / 4 柠檬奶油 / 5 海盐气泡 / 6 涨停红（当前默认）
    this.styleId = 6;
    try {
      if (typeof window !== 'undefined' && window.__STYLE) this.styleId = clamp(Number(window.__STYLE) || 1, 1, STYLES.length);
    } catch (e) {}
    this.summary = { cash: 10000, totalPnl: 0, totalReturnPct: 0, runs: 0, totalStars: 0 };
    this.selectPage = 0;
    this.overlayBusy = 0;   // 拉起广告/关注面板/分享等外部界面时，onHide 不触发自动结算
    this.abandoning = false;
    this.abandonTry = 0;
    this.rank = null;
    this.board = null; // 排行榜浮层：{ tab: 0 }
    this.toast = null;
    this.cross = null;
    this.drag = null;
    this.geo = null;
    this.kAnim = 1;
    this._kAnimTimer = null;
    const stTop = (sys.safeArea && sys.safeArea.top) || sys.statusBarHeight || 0;
    this.topPad = Math.max(10, Math.min(stTop + 8, 56));
    this.initAudio();
    this.initRecorder();
    if (typeof tt.onShareAppMessage === 'function') {
      tt.onShareAppMessage(() => this.sharePayload('menu'));
    }

    tt.onTouchStart(e => {
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (!t) return;
      this.onTap(Number(t.clientX), Number(t.clientY));
    });

    tt.onTouchMove(e => {
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (!t) return;
      this.onMove(Number(t.clientX), Number(t.clientY));
    });

    tt.onTouchEnd(e => {
      const t = (e.changedTouches && e.changedTouches[0]) || null;
      this.onEnd(t ? Number(t.clientX) : null, t ? Number(t.clientY) : null);
    });

    if (latestShow) this.onAppShow(latestShow);
    this.checkSidebar();
    this.boot();
  }

  // ---------- 音乐 / 录屏 / 分享 ----------

  initAudio() {
    if (typeof tt.createInnerAudioContext !== 'function') return;
    if (this.bgm) return;
    try {
      this.bgm = tt.createInnerAudioContext();
      this.bgm.src = 'assets/bgm-loop.wav';
      this.bgm.loop = true;
      this.bgm.volume = 0.26;
      if (typeof this.bgm.obeyMuteSwitch !== 'undefined') this.bgm.obeyMuteSwitch = false;
      // 自动播放被系统拦掉时，把标记放开，第一次触摸还能再试
      if (typeof this.bgm.onError === 'function') this.bgm.onError(() => { this.audioStarted = false; });
    } catch (e) {
      this.bgm = null;
    }
  }

  playSfx(kind) {
    if (!this.sfxOn || typeof tt.createInnerAudioContext !== 'function') return;
    try {
      if (!this.sfx[kind]) {
        const a = tt.createInnerAudioContext();
        a.src = kind === 'win' ? 'assets/sfx-win.wav' : 'assets/sfx-lose.wav';
        a.volume = 0.55;
        if (typeof a.obeyMuteSwitch !== 'undefined') a.obeyMuteSwitch = false;
        this.sfx[kind] = a;
      }
      const a = this.sfx[kind];
      try { a.stop(); } catch (e) {}
      a.play();
    } catch (e) {}
  }

  startAudioOnce() {
    if (this.audioStarted || !this.bgm || !this.bgmOn) return;
    this.audioStarted = true;
    try { this.bgm.play(); } catch (e) {}
  }

  toggleBgm() {
    this.bgmOn = !this.bgmOn;
    setStorage('nz_bgm_on', this.bgmOn ? '1' : '0');
    if (!this.bgm) {
      this.initAudio();
    }
    try {
      if (this.bgmOn) { this.audioStarted = true; this.bgm.play(); }
      else this.bgm.pause();
    } catch (e) {}
    this.draw();
  }

  toggleSfx() {
    this.sfxOn = !this.sfxOn;
    setStorage('nz_sfx_on', this.sfxOn ? '1' : '0');
    if (this.sfxOn) this.playSfx('win');
    this.draw();
  }

  initRecorder() {
    if (typeof tt.getGameRecorderManager !== 'function') return;
    try {
      this.recorder = tt.getGameRecorderManager();
      this.recorder.onStop(res => {
        this.recording = false;
        this.videoPath = (res && res.videoPath) || '';
        this.videoPathAt = this.videoPath ? Date.now() : 0;
        if (this.pendingVideoShare) {
          this.pendingVideoShare = false;
          setTimeout(() => this.shareVideoNow(), 350);
          return;
        }
        this.shareMsg = this.videoPath ? '录屏已准备好，可以分享到抖音了' : '录屏没有生成，请重试';
        this.draw();
      });
      this.recorder.onError(() => {
        this.recording = false;
        this.videoPath = '';
        this.pendingVideoShare = false;
        this.shareMsg = '录屏出错，请重试';
        this.draw();
      });
    } catch (e) {
      this.recorder = null;
    }
  }

  startRecording() {
    if (!this.recorder || this.recording) return;
    this.videoPath = '';
    try {
      this.recorder.start({ duration: 180 });
      this.recording = true;
    } catch (e) {}
  }

  stopRecording() {
    if (!this.recorder || !this.recording) return;
    try { this.recorder.stop(); } catch (e) {}
  }

  shareTitle() {
    const r = this.result;
    const n = this.levelIndex + 1;
    if (r) return '我在《牛熊闯关》第' + n + '关拿到' + r.stars + '星，收益' + (r.returnPct >= 0 ? '+' : '') + fmt(r.returnPct) + '%，累计总资产' + fmt(r.equity) + '，你能超过我吗？';
    return '《牛熊闯关》看K线做决策，5跳挑战你的盘感！';
  }

  sharePayload(kind) {
    const title = this.shareTitle();
    const base = {
      title,
      desc: '历史K线闯关，娱乐计分，不构成投资建议。',
      query: 'from=share&level=' + (this.levelIndex + 1),
      success: () => { this.shareMsg = '分享成功'; this.draw(); },
      fail: () => { this.shareMsg = '分享已取消或失败'; this.draw(); }
    };
    if (kind === 'video') {
      base.channel = 'video';
      // createChallenge / video_title 是 video 通道的必填项，缺了会被发布器判为失效
      base.extra = {
        createChallenge: false,
        video_title: title,
        videoTopics: ['牛熊闯关', 'K线闯关', '小游戏'],
        hashtag_list: ['牛熊闯关', 'K线闯关', '小游戏'],
        withVideoId: true
      };
      if (this.videoPath) base.extra.videoPath = this.videoPath;
    } else if (kind === 'picture') {
      const path = this.buildShareCard();
      if (!path) return base;
      base.channel = 'picture';
      base.extra = {
        picturePath: [path],
        contentTitle: title,
        contentDescription: '来《牛熊闯关》挑战历史K线决策！',
        hashtag_list: ['牛熊闯关', 'K线闯关', '小游戏']
      };
    }
    return base;
  }

  buildShareCard() {
    if (typeof tt.createCanvas !== 'function') return '';
    try {
      const c = tt.createCanvas();
      const w = 600, h = 800;
      c.width = w; c.height = h;
      const g = c.getContext('2d');
      const grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#3c1d79');
      grad.addColorStop(0.55, '#6b42c8');
      grad.addColorStop(1, '#241150');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) {
        const x = (i * 97 + 31) % w, y = (i * 53 + 19) % h;
        g.fillStyle = 'rgba(255,255,255,' + (0.12 + (i % 4) * 0.06) + ')';
        g.beginPath(); g.arc(x, y, 2 + (i % 3), 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = 'rgba(255,255,255,.16)';
      g.beginPath(); g.arc(90, 110, 58, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffd84d';
      g.beginPath(); g.arc(90, 110, 40, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff8f0';
      g.font = 'bold 42px sans-serif';
      g.textAlign = 'center';
      g.fillText('牛熊闯关', w / 2, 92);
      g.font = 'bold 26px sans-serif';
      g.fillStyle = '#cfc2ef';
      g.fillText('看 K 线 · 做决策 · 闯关卡', w / 2, 136);
      const r = this.result || { stars: 0, returnPct: 0, pnl: 0, equity: 10000, totalPct: 0 };
      const sum = this.summary || {};
      const runs = Number(sum.runs || 1);
      const totalPnl = Number(r.totalPct != null && r.equity != null ? (r.equity - 10000) : 0);
      g.fillStyle = 'rgba(32,18,63,.72)';
      g.fillRect(70, 190, w - 140, 340);
      g.strokeStyle = '#ffd84d'; g.lineWidth = 4;
      g.strokeRect(70, 190, w - 140, 340);

      g.fillStyle = '#fff8f0';
      g.font = 'bold 28px sans-serif';
      g.fillText('我的闯关战绩', w / 2, 236);

      g.font = 'bold 68px sans-serif';
      g.fillStyle = '#ffd84d';
      g.fillText('★'.repeat(Math.max(0, r.stars)), w / 2, 316);

      g.font = 'bold 46px sans-serif';
      g.fillStyle = '#ff8aa4';
      g.fillText((r.returnPct >= 0 ? '+' : '') + fmt(r.returnPct) + '%', w / 2, 384);
      g.font = '20px sans-serif';
      g.fillStyle = '#cfc2ef';
      g.fillText('本关收益率', w / 2, 404);

      g.font = 'bold 30px sans-serif';
      g.fillStyle = '#fff8f0';
      g.fillText('闯关 ' + runs + ' 次', w / 2 - 120, 462);
      g.fillText('共赚 ' + (totalPnl >= 0 ? '+' : '') + fmt(totalPnl) + ' 元', w / 2 + 110, 462);
      g.font = '20px sans-serif';
      g.fillStyle = '#cfc2ef';
      g.fillText('总收益率 ' + (Number(r.totalPct || 0) >= 0 ? '+' : '') + fmt(r.totalPct || 0) + '%', w / 2, 492);

      g.fillStyle = '#ffd84d';
      g.beginPath();
      const bx = 130, by = 580, bw = 340, bh = 86, br = 43;
      g.moveTo(bx + br, by);
      g.arcTo(bx + bw, by, bx + bw, by + bh, br);
      g.arcTo(bx + bw, by + bh, bx, by + bh, br);
      g.arcTo(bx, by + bh, bx, by, br);
      g.arcTo(bx, by, bx + bw, by, br);
      g.closePath();
      g.fill();
      g.fillStyle = '#20123f';
      g.font = 'bold 32px sans-serif';
      g.fillText('来挑战我', w / 2, by + bh / 2 + 11);
      g.fillStyle = '#cfc2ef';
      g.font = '20px sans-serif';
      g.fillText('抖音搜索「牛熊闯关」', w / 2, 724);
      const opts = { x: 0, y: 0, width: w, height: h, destWidth: 600, destHeight: 800, fileType: 'png' };
      if (typeof c.toTempFilePathSync === 'function') return c.toTempFilePathSync(opts);
      return '';
    } catch (e) {
      return '';
    }
  }

  shareResult(kind) {
    if (this.shareBusy) return;
    if (kind === 'picture' && !this.result) return;
    if (kind === 'video') {
      this.shareVideoNow();
      return;
    }
    if (typeof tt.shareAppMessage !== 'function') {
      this.shareMsg = '当前版本不支持分享，请升级抖音';
      this.draw();
      return;
    }
    this.shareBusy = true;
    this.shareMsg = '正在生成分享图…';
    this.draw();
    try {
      tt.shareAppMessage(this.sharePayload(kind));
    } catch (e) {
      this.shareMsg = '分享失败：' + (e.message || '未知错误');
      this.draw();
    }
    setTimeout(() => { this.shareBusy = false; this.draw(); }, 1500);
  }

  // 视频分享：录屏文件是临时文件，可能被系统清理，也可能还在录制中。
  // 统一走这里：先等录屏收尾 → 校验文件 → 再拉起发布器。
  shareVideoNow() {
    if (this.shareBusy) return;
    if (typeof tt.shareAppMessage !== 'function') {
      this.shareMsg = '当前版本不支持分享，请升级抖音';
      this.draw();
      return;
    }
    if (this.recording) {
      this.pendingVideoShare = true;
      this.shareMsg = '正在收尾录屏，马上拉起发布器…';
      this.draw();
      this.stopRecording();
      setTimeout(() => {
        if (!this.pendingVideoShare) return;
        this.pendingVideoShare = false;
        this.recording = false;
        this.shareMsg = '录屏没拿到，直接拍一段';
        this.draw();
        this.shareVideoNow();
      }, 2500);
      return;
    }
    if (!this.videoPath) {
      this.shareMsg = '这局没录到视频，玩一局后再分享';
      this.draw();
      return;
    }
    if (typeof tt.getFileSystemManager === 'function') {
      let ok = true;
      try { tt.getFileSystemManager().accessSync(this.videoPath); } catch (e) { ok = false; }
      if (!ok) {
        this.videoPath = '';
        this.shareMsg = '录屏文件已过期，重玩一局再分享';
        this.draw();
        return;
      }
    }
    this.shareBusy = true;
    this.shareMsg = '正在打开抖音发布器…';
    this.draw();
    try {
      tt.shareAppMessage(this.sharePayload('video'));
    } catch (e) {
      this.shareMsg = '分享失败：' + (e.message || '未知错误');
      this.draw();
    }
    setTimeout(() => { this.shareBusy = false; this.draw(); }, 2000);
  }

  // ---------- 侧边栏复访（平台必接） ----------

  checkSidebar() {
    if (typeof tt.checkScene !== 'function') {
      this.sidebar.checked = true;
      return;
    }
    try {
      tt.checkScene({
        scene: 'sidebar',
        success: res => {
          this.sidebar.checked = true;
          this.sidebar.available = !!(res && res.isExist);
          if (this.sidebar.fromSidebar && this.sidebar.available && !this.sidebar.claimed) {
            this.sidebar.show = true;
          }
          this.draw();
        },
        fail: () => {
          this.sidebar.checked = true;
          this.sidebar.available = false;
          this.draw();
        }
      });
    } catch (e) {
      this.sidebar.checked = true;
      this.sidebar.available = false;
    }
  }

  onAppShow(op) {
    this.sidebar.fromSidebar = isSidebarLaunch(op);
    this.sidebar.msg = '';
    if (this.sidebar.fromSidebar && this.sidebar.available && !this.sidebar.claimed) {
      this.sidebar.show = true;
    }
    if (this.state) this.draw();
    if (this.audioStarted && this.bgm && this.bgmOn) {
      try { this.bgm.play(); } catch (e) {}
    }
  }

  openSidebar() {
    this.sidebar.msg = '';
    this.sidebar.show = true;
    this.draw();
  }

  goSidebar() {
    this.sidebar.show = false;
    this.sidebar.msg = '';
    this.draw();
    if (typeof tt.navigateToScene !== 'function') {
      this.sidebar.msg = '当前版本不支持侧边栏，请升级抖音';
      this.sidebar.show = true;
      this.draw();
      return;
    }
    try {
      navigateToSidebarScene(() => {
        this.sidebar.msg = '跳转失败，请从抖音首页侧边栏进入';
        this.sidebar.show = true;
        this.draw();
      });
    } catch (e) {
      this.sidebar.msg = '跳转失败，请从抖音首页侧边栏进入';
      this.sidebar.show = true;
      this.draw();
    }
  }

  claimSidebar() {
    if (this.sidebar.busy || this.sidebar.claimed) return;
    if (!this.sidebar.fromSidebar) return this.goSidebar();
    this.sidebar.busy = true;
    this.sidebar.msg = '正在领取…';
    this.draw();
    this.request('/api/sidebar/reward', { method: 'POST' }).then(r => {
      this.sidebar.busy = false;
      this.sidebar.claimed = true;
      this.sidebar.claimDay = localDayKey();
      setStorage('nz_sidebar_claim_day', this.sidebar.claimDay);
      if (this.state && r.items) this.state.items = r.items;
      this.sidebar.msg = r.already ? '今天已经领过了，明天再来' : '已领取提示道具 ×1';
      this.sidebar.show = true;
      this.draw();
    }).catch(e => {
      this.sidebar.busy = false;
      this.sidebar.msg = (e && e.message) || '领取失败，请稍后再试';
      this.sidebar.show = true;
      this.draw();
    });
  }

  // ---------- network ----------

  request(path, opts) {
    const o = opts || {};
    const method = o.method || 'GET';
    const data = o.data || {};
    const auth = o.auth !== false;
    return new Promise((resolve, reject) => {
      const header = { 'content-type': 'application/json' };
      if (auth && this.token) header.Authorization = 'Bearer ' + this.token;
      tt.request({
        url: CONFIG.API_BASE + path,
        method,
        data,
        header,
        dataType: 'json',
        success: res => {
          let body = res.data;
          if (typeof body === 'string') {
            try { body = JSON.parse(body); } catch (e) { body = {}; }
          }
          if (res.statusCode >= 200 && res.statusCode < 300) return resolve(body || {});
          const err = new Error((body && body.error) || ('HTTP ' + res.statusCode));
          err.status = res.statusCode;
          reject(err);
        },
        fail: err => reject(new Error((err && err.errMsg) || '网络请求失败'))
      });
    });
  }

  login() {
    return new Promise((resolve, reject) => {
      tt.login({
        success: res => {
          if (!res.code) return reject(new Error('tt.login 未返回 code'));
          resolve(res.code);
        },
        fail: err => reject(new Error((err && err.errMsg) || '抖音登录失败'))
      });
    }).then(code => this.request('/api/login', {
      method: 'POST',
      data: { code },
      auth: false
    })).then(r => {
      if (!r.token) throw new Error('服务端未返回 token');
      this.token = r.token;
      setStorage('nz_token', r.token);
    });
  }

  async boot() {
    this.busy = true;
    this.error = '';
    this.result = null;
    this.state = null;
    this.scene = 'start';
    this.loadingText = '正在进入市场…';
    this.draw();
    try {
      await this.login();
      this.cfg = await this.request('/api/config', { auth: false });
      const list = await this.request('/api/levels');
      this.levels = list.levels || [];
      this.summary = list.summary || this.summary;
      if (!this.levels.length) throw new Error('关卡正在整理中，稍后再来');
      this.busy = false;
      this.selectPage = 0;
      this.draw();
      // 开始页就要有 BGM：初始化后立刻试播一次，被系统拦了再等第一次触摸
      this.initAudio();
      this.startAudioOnce();
      this.request('/api/rank').then((r) => { this.rank = r; this.draw(); }).catch(() => {});
    } catch (e) {
      this.error = e.message || '进入失败';
      this.busy = false;
      this.draw();
    }
  }

  // 回到选关页：重新拉一次关卡，保证星星/首次得分是最新的
  async openSelect() {
    this.scene = 'select';
    this.state = null;
    this.result = null;
    this.cross = null;
    this.dialog = null;
    this.board = null;
    this.shareMsg = '';
    this.busy = false;
    this.stopRecording();
    this.draw();
    try {
      const list = await this.request('/api/levels');
      this.levels = list.levels || this.levels;
      this.summary = list.summary || this.summary;
      this.draw();
      this.request('/api/rank').then((r) => { this.rank = r; this.draw(); }).catch(() => {});
    } catch (e) {}
  }

  async startLevel(levelId) {
    this.busy = true;
    this.result = null;
    this.state = null;
    this.log = '加载关卡…';
    this.draw();
    try {
      const r = await this.request('/api/run/start', {
        method: 'POST',
        data: { levelId }
      });
      this.level = r.level;
      this.summary = r.summary || this.summary;
      this.scene = 'play';
      this.cross = null;
      this.state = {
        runId: r.runId,
        level: r.level,
        history: r.history || [],
        warmup: r.warmup || [],
        historyN: (r.history || []).length,
        note: (r.level && r.level.note) || '',
        story: (r.level && r.level.story) || '',
        visible: (r.history || []),
        group: [],
        frame: r.frame || 1,
        totalFrames: r.totalFrames || 5,
        stepBars: r.stepBars || [1, 1, 1, 1, 1],
        totalBars: r.totalBars || (r.group || []).length,
        hints: r.hints === undefined ? 1 : r.hints,
        items: r.items || { hint: 1, undo: 1, replay: 1 },
        unlocked: r.unlocked || [],
        activeIndicator: '',
        optional: (r.level && r.level.indicators) || [],
        indMeta: (r.level && r.level.indicatorMeta) || [],
        ind: r.ind || null,
        indStart: r.indStart || 0,
        portfolio: r.portfolio,
        result: null
      };
      this.levelIndex = Math.max(0, this.levels.findIndex(l => l.id === r.level.id));
      this.log = '先看这 ' + (r.history || []).length + ' 根历史 K 线，决定买、卖，还是跳过。';
      this.busy = false;
      this.shareMsg = '';
      this.dialog = null;
      this.storySheet = false;
      this.idleTip = false;
      this.pendingVideoShare = false;
      this.startRecording();
      this.resetIdle();
      this.draw();
      this.playCandleAnim();
    } catch (e) {
      this.error = e.message || '关卡加载失败';
      this.busy = false;
      this.draw();
    }
  }

  act(action) {
    if (this.busy || !this.state || this.result) return;
    this.busy = true;
    this.cross = null;
    const frame = this.state.frame;
    this.request('/api/run/step', {
      method: 'POST',
      data: { runId: this.state.runId, frame, action }
    }).then(r => {
      if (r.done && r.group && r.group.length) {
        // 最后一跳：先把这几根 K 线展示出来，并且静置一小会儿（finalHoldAt），
        // 让玩家一定看得到最后的形态；之后持仓显示「卖」、空仓显示「→」，再点才进结算页
        this.state.frame = r.frame;
        this.state.portfolio = r.portfolio;
        this.state.visible = this.state.visible.concat(r.group);
        this.holdFinal(r.result, r.summary, r.holding != null ? !!r.holding : Number((r.portfolio && r.portfolio.shares) || 0) > 0);
      } else if (r.done) {
        // 兼容旧服务端（0.9.42 及更早）：它把最后一跳和结算一次返回、group 为空，
        // 但 result.play 里有全部 K 线，客户端自己补上这几根并静置，别直接跳结算页
        const result = r.result;
        if (result && Array.isArray(result.play) && result.play.length) {
          const histN = (this.state.history || []).length;
          const seen = Math.max(0, this.state.visible.length - histN);
          if (result.play.length > seen) this.state.visible = this.state.visible.concat(result.play.slice(seen));
          const base = this.state.portfolio || {};
          this.state.portfolio = Object.assign({}, base, {
            equity: result.equity != null ? result.equity : base.equity,
            returnPct: result.returnPct != null ? result.returnPct : base.returnPct
          });
          const holdingOld = !!(result.forcedClose && result.forcedClose.price != null);
          this.state.frame = frame + 1;
          this.holdFinal(result, r.summary, holdingOld);
        } else {
          this.applyResult(r);
        }
      } else {
        this.state.frame = r.frame;
        this.state.portfolio = r.portfolio;
        const group = r.group || (r.candle ? [r.candle] : []);
        if (group.length) this.state.visible = this.state.visible.concat(group);
        const name = { buy: '买入', sell: '卖出', skip: '跳过' }[action] || action;
        const last = this.state.visible[this.state.visible.length - 1];
        const fill = r.fillPrice != null ? r.fillPrice : last.close;
        this.log = '第 ' + (r.frame - 1) + ' 跳（' + name + ' @' + fmt(fill) + '）：收 ' + fmt(last.close) +
          '，总资产 ' + fmt(r.portfolio.equity);
      }
    }).catch(e => {
      this.log = '操作失败：' + (e.message || '未知错误');
    }).then(() => {
      this.busy = false;
      if (this.state && this.state.frame !== frame) this.playCandleAnim();
      else this.draw();
    });
  }

  // 最后一跳的“定格”：K 线先上屏，静置 1.5s 后才放出「卖 / →」，点它才进结算页
  holdFinal(result, summary, holding) {
    const st = this.state;
    if (!st || !result) return;
    st.finished = true;
    this.finalPending = { result, summary };
    this.finalHolding = !!holding;
    this.finalHoldAt = Date.now() + 1500;
    this.log = '最后一跳走完了，点「' + (holding ? '卖' : '→') + '」看本关结果。';
    setTimeout(() => { if (this.finalPending && this.state && this.state.finished) this.draw(); }, 1560);
  }

  // 本跳 K 线逐根长出来的动效：0 → 1 的进度喂给 drawChartPro，~0.45s 一版
  playCandleAnim() {
    if (this._kAnimTimer) { clearTimeout(this._kAnimTimer); this._kAnimTimer = null; }
    const dur = 460;
    const t0 = Date.now();
    this.kAnim = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - t0) / dur);
      this.kAnim = t;
      this.draw();
      if (t < 1) this._kAnimTimer = setTimeout(tick, 32);
      else { this._kAnimTimer = null; this.kAnim = 1; }
    };
    this._kAnimTimer = setTimeout(tick, 16);
  }

  // 结算落地：正常打完 / 中途退出共用一套，保证两种路径的账户与榜单刷新一致
  applyResult(r) {
    if (!r || !r.result) return;
    const st = this.state;
    this.result = r.result;
    if (st) {
      st.result = r.result;
      const played = r.earlyExit && r.playedBars != null ? r.playedBars : (r.result.play || []).length;
      st.visible = (st.history || []).concat((r.result.play || []).slice(0, played));
      const eq = Number(r.result.equity) || Number(st.portfolio && st.portfolio.equity) || 0;
      st.portfolio = { equity: eq, returnPct: r.result.returnPct, shares: 0, price: 0, startCash: r.result.startCash, pnl: r.result.pnl };
      st.summary = this.summary;
      st.frame = st.totalFrames;
      st.endedEarly = !!r.earlyExit;
    }
    if (r.summary) this.summary = r.summary;
    this.log = r.earlyExit ? '中途退出，已按当前价结算本关。' : '本局结束。';
    if (r.earlyExit) this.result.earlyExit = true;
    this.stopRecording();
    this.idleTip = false;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    // 星星逐颗点亮：结算那一刻起，每颗星间隔 0.12s 弹出
    this.starAnimStart = Date.now();
    this.starAnimOn = true;
    this.runStarAnim();
    // 0.00% 不放失败音，避免刚进关就响一次
    if (r.result.returnPct > 0) this.playSfx('win');
    else if (r.result.returnPct < 0) this.playSfx('lose');
    // 结算后刷新关卡/账户，保证「下一关」解锁状态与累计资产是最新的
    this.request('/api/levels').then(l => {
      this.levels = l.levels || this.levels;
      this.summary = l.summary || this.summary;
      this.draw();
    }).catch(() => {});
    this.request('/api/rank').then(rk => { this.rank = rk; }).catch(() => {});
    this.draw();
  }

  // 中途退出：只在「已经做过至少一次决策」时结算；广告/关注/分享拉起的 onHide 不算退出
  onAppHide() {
    if (this.overlayBusy > 0) return;
    if (this.scene !== 'play' || this.result || !this.state) return;
    // 最后一跳预览中：服务端其实已结算，但玩家还没点「卖/→」看结果，
    // 这时切后台不能顺手把结算页弹出来，否则就变成“没停留直接结算”
    if (this.finalPending) return;
    if (Number(this.state.frame || 1) <= 1) return;
    if (this.abandoning) return;
    this.abandoning = true;
    this.abandonTry = Date.now();
    this.request('/api/run/abandon', { method: 'POST', data: { runId: this.state.runId } })
      .then(r => {
        this.abandoning = false;
        if (r && r.done) this.applyResult(r);
      })
      .catch(() => { this.abandoning = false; });
  }

  // 点「返回」离开进行中的关卡：同样按当前价结算，不能白打
  exitLevel() {
    const st = this.state;
    if (!st || this.result || this.busy) return this.openSelect();
    if (Number(st.frame || 1) <= 1) return this.openSelect();
    this.busy = true;
    this.request('/api/run/abandon', { method: 'POST', data: { runId: st.runId } })
      .catch(() => {})
      .then(r => {
        this.busy = false;
        if (r && r.done) this.applyResult(r);
        this.openSelect();
        this.showToast('已按当前价结算本关');
      });
  }

  // ---------- 关注抖音号 / 添加桌面 ----------

  followDouyin() {
    if (typeof tt.openAwemeUserProfile !== 'function') {
      this.showToast('当前版本不支持关注，请升级抖音');
      return;
    }
    this.overlayBusy++;
    try {
      tt.openAwemeUserProfile({
        success: res => {
          this.overlayBusy = Math.max(0, this.overlayBusy - 1);
          this.showToast(res && res.hasFollowed ? '已关注，福利在做了' : '已打开官方抖音号主页');
        },
        fail: res => {
          this.overlayBusy = Math.max(0, this.overlayBusy - 1);
          const no = res && (res.errNo || res.errCode);
          // 21102 / -5：后台还没绑定要展示的抖音号
          this.showToast(no === 21102 || no === -5 ? '还没绑定官方抖音号，稍后再试' : '打开抖音号失败，稍后再试');
        }
      });
    } catch (e) {
      this.overlayBusy = Math.max(0, this.overlayBusy - 1);
      this.showToast('打开抖音号失败，稍后再试');
    }
  }

  // 必须在 tt.onTouchEnd 回调里同步调用，否则平台会拒绝
  addShortcutNow() {
    if (typeof tt.addShortcut !== 'function') {
      this.showToast('当前版本不支持添加到桌面');
      return;
    }
    try {
      tt.addShortcut({
        success: () => this.showToast('已添加到桌面'),
        fail: err => {
          const msg = String((err && err.errMsg) || '');
          this.showToast(msg.indexOf('cancel') >= 0 ? '已取消添加' : '添加失败，稍后再试');
        }
      });
    } catch (e) {
      this.showToast('添加失败，稍后再试');
    }
  }

  // ---------- 弹窗 ----------

  openDialog(d) {
    this.dialog = d;
    this.idleTip = false;
    this.draw();
  }

  closeDialog() {
    this.dialog = null;
    this.draw();
  }

  // ---------- 指标解锁：先确认，再扣免费次数/提示道具 ----------
  // 同时只挂一个指标：点另一个就换过去，点自己就是关掉（避免 BOLL/EXPMA 压在 MA 上）。

  clickIndicator(name) {
    if (this.busy || !this.state || this.result) return;
    const st = this.state;
    if (!(st.optional || []).includes(name)) return;
    if (st.activeIndicator === name) {
      st.activeIndicator = '';
      this.log = '已关闭 ' + name + ' 指标。';
      this.draw();
      return;
    }
    if (st.unlocked.includes(name)) {
      st.activeIndicator = name;
      this.log = '当前只看 ' + name + '，再点一次可关闭。';
      this.draw();
      return;
    }
    const free = Number(st.hints || 0) > 0;
    const hintItems = (st.items && Number(st.items.hint)) || 0;
    if (free) {
      this.openDialog({
        kind: 'unlock',
        name,
        title: '解锁指标 ' + name,
        text: '每关可免费解锁 1 个指标。确认解锁后可在图上查看，来回切换不再消耗。',
        ok: '确认解锁'
      });
    } else if (hintItems > 0) {
      this.openDialog({
        kind: 'unlock',
        name,
        title: '解锁指标 ' + name,
        text: '本关免费解锁已用完，本次将消耗 1 个提示道具（当前 ' + hintItems + ' 个）。',
        ok: '消耗道具解锁'
      });
    } else {
      this.openDialog({
        kind: 'ad',
        item: 'hint',
        name,
        title: '提示道具不足',
        text: '看一段激励视频可获得 1 个提示道具，看完自动到账。',
        ok: '看视频获取'
      });
    }
  }

  unlockIndicator(name) {
    if (this.busy || !this.state || this.result) return;
    const st = this.state;
    if (!(st.optional || []).includes(name)) return;
    this.busy = true;
    this.log = '正在解锁 ' + name + '…';
    this.draw();
    this.request('/api/run/hint', {
      method: 'POST',
      data: { runId: st.runId, indicator: name }
    }).then(r => {
      st.hints = r.hints;
      st.items = r.items || st.items;
      st.unlocked = r.unlocked || st.unlocked.concat(name);
      st.activeIndicator = name;
      this.showToast((r.source === 'free' ? '用掉本关免费提示，解锁 ' : '消耗 1 个提示道具，解锁 ') + name);
    }).catch(e => {
      this.log = e.status === 409 ? '提示次数和提示道具都不足。' : ('解锁失败：' + (e.message || '未知错误'));
    }).then(() => {
      this.busy = false;
      this.draw();
    });
  }

  // ---------- 激励视频 ----------

  watchAd(item, after) {
    this.dialog = null;
    const cfg = this.cfg || {};
    if (!cfg.adUnitId) {
      this.openDialog({
        kind: 'info',
        title: '广告位还没配置',
        text: '激励视频广告位还没开通，暂时领不到道具。可以每天从抖音首页侧边栏进来领 1 个提示道具。',
        ok: '知道了'
      });
      return;
    }
    if (typeof tt.createRewardedVideoAd !== 'function') {
      this.openDialog({ kind: 'info', title: '当前版本不支持', text: '请升级抖音后再试。', ok: '知道了' });
      return;
    }
    try {
      if (!this.ad) this.ad = tt.createRewardedVideoAd({ adUnitId: cfg.adUnitId });
      const ad = this.ad;
      const onClose = res => {
        try { ad.offClose(onClose); } catch (e) {}
        this.overlayBusy = Math.max(0, this.overlayBusy - 1);
        if (res && res.isEnded) this.claimAdItem(item, after);
        else { this.log = '视频没看完，没有领到道具'; this.draw(); }
      };
      ad.onClose(onClose);
      this.overlayBusy++;
      const show = ad.show();
      if (show && show.catch) {
        show.catch(() => ad.load().then(() => ad.show()).catch(() => {
          this.overlayBusy = Math.max(0, this.overlayBusy - 1);
          this.log = '广告加载失败，稍后再试';
          this.draw();
        }));
      }
    } catch (e) {
      this.overlayBusy = Math.max(0, this.overlayBusy - 1);
      this.log = '广告拉起失败：' + (e.message || '未知错误');
      this.draw();
    }
  }

  claimAdItem(item, after) {
    this.request('/api/items/ad', { method: 'POST', data: { type: item } }).then(r => {
      if (this.state) this.state.items = r.items || this.state.items;
      const label = { hint: '提示', undo: '反悔', replay: '重演' }[item] || '道具';
      this.log = '看广告获得 1 个' + label + '道具。';
      this.draw();
      if (after) after();
    }).catch(e => {
      this.log = (e && e.message) || '领取失败';
      this.draw();
    });
  }

  undoAction() {
    if (this.busy || !this.state || this.result) return;
    const st = this.state;
    if (!st.items || Number(st.items.undo) <= 0) {
      this.openDialog({
        kind: 'ad',
        item: 'undo',
        title: '反悔道具不足',
        text: '看一段激励视频可获得 1 个反悔道具，看完自动到账。',
        ok: '看视频获取'
      });
      return;
    }
    this.busy = true;
    this.log = '正在反悔…';
    this.draw();
    this.request('/api/run/undo', {
      method: 'POST',
      data: { runId: st.runId }
    }).then(r => {
      st.frame = r.frame;
      st.visible = st.history.concat(r.visiblePlay || []);
      st.portfolio = r.portfolio;
      st.hints = r.hints;
      st.unlocked = r.unlocked || st.unlocked;
      st.items = r.items || st.items;
      this.log = '已反悔，回到第 ' + r.frame + ' 跳。';
    }).catch(e => {
      this.log = e.status === 409 ? (e.message || '反悔道具不足') : ('反悔失败：' + (e.message || '未知错误'));
    }).then(() => {
      this.busy = false;
      this.draw();
    });
  }

  // 再玩本关：消耗 1 个重演道具（结算页和进行中都能用），没有就看广告
  replayLevel() {
    if (this.busy || !this.state) return;
    const st = this.state;
    const replayN = Number((st.items && st.items.replay) || 0);
    if (replayN <= 0) {
      this.openDialog({
        kind: 'ad',
        item: 'replay',
        after: 'replay',
        title: '重演道具不足',
        text: '再玩本关要消耗 1 个重演道具。看一段激励视频可获得 1 个，看完自动到账。',
        ok: '看视频获取'
      });
      return;
    }
    if (this.busy) return;
    this.busy = true;
    this.log = '正在重演本关…';
    this.draw();
    const req = this.result
      ? this.request('/api/items/use', { method: 'POST', data: { type: 'replay' } })
      : this.request('/api/run/item', { method: 'POST', data: { runId: st.runId, item: 'replay' } });
    req.then(r => {
      if (r && r.items) st.items = r.items;
      this.startLevel(st.level.id);
    }).catch(e => {
      this.busy = false;
      this.log = e.status === 409 ? (e.message || '重演道具不足') : ('重演失败：' + (e.message || '未知错误'));
      this.draw();
    });
  }

  replayThenStart(levelId) {
    if (this.busy) return;
    this.busy = true;
    this.draw();
    this.request('/api/items/use', { method: 'POST', data: { type: 'replay' } }).then(() => {
      this.busy = false;
      this.startLevel(levelId);
    }).catch(e => {
      this.busy = false;
      if (e.status === 409) {
        this.openDialog({
          kind: 'ad', item: 'replay', after: 'start', levelId,
          title: '重演道具不足',
          text: '再玩已通关的关卡要消耗 1 个重演道具。看一段激励视频可获得 1 个，看完自动到账。',
          ok: '看视频获取'
        });
      } else {
        this.log = '重演失败：' + (e.message || '未知错误');
        this.draw();
      }
    });
  }

  useHintItem() {
    if (this.busy || !this.state || this.result) return;
    const st = this.state;
    if (!st) return;
    const locked = (st.optional || []).filter(name => !st.unlocked.includes(name));
    if (!locked.length) {
      this.openDialog({ kind: 'info', title: '指标都解锁了', text: '本关可选指标已经全部解锁，再点指标栏即可来回切换。', ok: '知道了' });
      return;
    }
    this.openDialog({
      kind: 'pick',
      title: '选一个指标解锁',
      text: '解锁后本关可随时切换查看。',
      options: locked,
      ok: '取消'
    });
  }

  // 点某个关卡：已通关的再玩要耗 1 个重演；未解锁的关卡直接拦下
  chooseLevel(id) {
    const i = this.levels.findIndex(l => l.id === id);
    if (i < 0) return;
    this.kStoryExpand = false;
    const lv = this.levels[i];
    this.levelIndex = i;
    if (!this.levelUnlocked(i)) return this.askUnlockAll(i);
    if (Number(lv.plays || 0) > 0) {
      this.openDialog({
        kind: 'replayLevel',
        levelId: id,
        title: '第 ' + (i + 1) + ' 关已经通关了',
        text: '这一关已经通关完成，再玩一次需要消耗一个历史重演道具，不会刷新首次通关收益。',
        ok: '消耗一个重演道具'
      });
      return;
    }
    this.startLevel(id);
  }

  // 关卡是否已解锁：第 1 关永久开；其余关要前一关通关；当天看过 3 次广告则全开
  levelUnlocked(i) {
    if (i <= 0) return true;
    if (getStorage('nz_unlock_day', '') === localDayKey()) return true;
    const prev = this.levels[i - 1];
    return !!prev && Number(prev.plays || 0) > 0;
  }

  askUnlockAll(i) {
    const adOff = !(this.cfg && this.cfg.adUnitId);
    this.openDialog({
      kind: 'unlockAll',
      levelIndex: i,
      title: '第 ' + (i + 1) + ' 关还没解锁',
      text: adOff
        ? '要先通关第 ' + i + ' 关才会解锁。正常情况下看 3 次激励视频可以解锁今日全部关卡，但广告位还没开通，本次先免费解锁。'
        : '要先通关第 ' + i + ' 关。也可以看 3 次激励视频，解锁今日全部关卡。',
      ok: adOff ? '免费解锁' : '看 3 次广告'
    });
  }

  showToast(text) {
    this.toast = { text: String(text || ''), until: Date.now() + 2200 };
    this.draw();
  }

  unlockAllToday() {
    setStorage('nz_unlock_day', localDayKey());
    this.showToast('今日全部关卡已解锁');
  }

  // 看 3 次广告解锁今日全部关卡；广告位没配就直接开（避免卡死流程）
  startUnlockAds() {
    if (!(this.cfg && this.cfg.adUnitId)) return this.unlockAllToday();
    let count = 0;
    const next = () => {
      if (count >= 3) return this.unlockAllToday();
      if (typeof tt.createRewardedVideoAd !== 'function') return this.unlockAllToday();
      let ad;
      try { ad = tt.createRewardedVideoAd({ adUnitId: this.cfg.adUnitId }); } catch (e) { return this.unlockAllToday(); }
      const onClose = res => {
        try { ad.offClose(onClose); } catch (e) {}
        if (res && res.isEnded) {
          count++;
          this.showToast('已看 ' + count + '/3 次，继续');
          next();
        } else {
          this.showToast('视频没看完，解锁取消');
        }
      };
      ad.onClose(onClose);
      const show = ad.show();
      if (show && show.catch) show.catch(() => ad.load().then(() => ad.show()).catch(() => this.unlockAllToday()));
    };
    next();
  }

  // ---------- 空闲提示：很久没动就给个引导 ----------

  resetIdle() {
    this.idleTip = false;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.idleHideTimer) clearTimeout(this.idleHideTimer);
    this.idleTimer = setTimeout(() => {
      if (this.state && !this.result && !this.busy && !this.dialog) {
        this.idleTip = true;
        this.draw();
        this.idleHideTimer = setTimeout(() => { this.idleTip = false; this.draw(); }, 9000);
      }
    }, 20000);
  }

  // ---------- drawing helpers ----------

  roundRect(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  fillRound(x, y, w, h, r, color) {
    ctx.fillStyle = color;
    this.roundRect(x, y, w, h, r);
    ctx.fill();
  }

  strokeRound(x, y, w, h, r, color, lineWidth) {
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth || 1;
    this.roundRect(x, y, w, h, r);
    ctx.stroke();
  }

  text(str, x, y, size, color, align, weight) {
    ctx.fillStyle = color || C.text;
    ctx.font = (weight || 'normal') + ' ' + size + 'px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif';
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(String(str), x, y);
  }

  // 真正的视觉居中：按字形实际上下沿算基线偏移，取不到度量时退回 0.36em
  textM(str, cx, cy, size, color, align, weight, vOff) {
    const s = String(str);
    ctx.fillStyle = color || C.text;
    ctx.font = (weight || 'normal') + ' ' + size + 'px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif';
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'alphabetic';
    let off = vOff;
    if (off == null) {
      off = 0.36;
      try {
        const m = ctx.measureText(s);
        const a = m.actualBoundingBoxAscent, d = m.actualBoundingBoxDescent;
        if (typeof a === 'number' && typeof d === 'number' && isFinite(a) && isFinite(d) && a > 0) off = (a - d) / 2 / size;
      } catch (e) { /* 老基础库没有字形度量，用默认值 */ }
    }
    ctx.fillText(s, cx, cy + size * off);
  }

  // 两个字的按钮，用全角空格把字撑开，别在按钮里挤成一小坨
  fitLabel(label, w, size) {
    const s = String(label == null ? '' : label);
    if (s.length === 2 && w >= size * 3.6 && /^[\u4e00-\u9fa5]{2}$/.test(s)) {
      return s[0] + '\u3000' + s[1];
    }
    return s;
  }

  // 贴纸艺术字：逐字轻微歪斜 + 彩色外圈 + 白描边 + 竖向渐变 + 顶部高光
  sticker(str, cx, cy, size, o) {
    o = o || {};
    const s = String(str == null ? '' : str);
    if (!s) return;
    const fam = o.family || '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Arial Rounded MT Bold",sans-serif';
    const chars = Array.from(s);
    ctx.save();
    ctx.font = '900 ' + size + 'px ' + fam;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    const widths = chars.map(ch => ctx.measureText(ch).width);
    const track = o.tracking == null ? size * 0.04 : o.tracking;
    const total = widths.reduce((a, b) => a + b, 0) + track * (chars.length - 1);
    let x = (o.align === 'left') ? cx : cx - total / 2;
    const baseY = cy + size * 0.36;
    const spots = [];
    chars.forEach((ch, i) => {
      const w = widths[i];
      spots.push({ ch, px: x + w / 2, w, rot: (i % 2 ? 1 : -1) * (o.wobble == null ? 0.022 : o.wobble) });
      x += w + track;
    });
    const place = (fn) => {
      spots.forEach(sp => {
        ctx.save();
        ctx.translate(sp.px, baseY);
        ctx.rotate(sp.rot);
        fn(sp);
        ctx.restore();
      });
    };
    // 三遍绘制：外圈 → 白边 → 填充。分遍才不会让后一个字的边压掉前一个字的字面
    ctx.strokeStyle = o.ring || o.deep || 'rgba(20,80,66,.28)';
    ctx.lineWidth = o.ringW == null ? size * 0.24 : o.ringW;
    place(sp => ctx.strokeText(sp.ch, 0, 0));
    ctx.strokeStyle = o.ringWhite || 'rgba(255,255,255,.98)';
    ctx.lineWidth = o.whiteW == null ? size * 0.16 : o.whiteW;
    place(sp => ctx.strokeText(sp.ch, 0, 0));
    place(sp => {
      const g = ctx.createLinearGradient(0, -size * 0.80, 0, size * 0.14);
      g.addColorStop(0, o.top || '#ffffff');
      g.addColorStop(0.52, o.mid || o.top || '#ffffff');
      g.addColorStop(1, o.bottom || o.deep || '#2EC49D');
      ctx.shadowColor = o.shadowColor || 'rgba(16,84,70,.30)';
      ctx.shadowBlur = o.shadowBlur == null ? size * 0.18 : o.shadowBlur;
      ctx.shadowOffsetY = o.shadowY == null ? size * 0.07 : o.shadowY;
      ctx.fillStyle = g;
      ctx.fillText(sp.ch, 0, 0);
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      if (o.gloss !== false) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(-sp.w, -size * 1.1, sp.w * 2, size * 0.62);
        ctx.clip();
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = 'rgba(255,255,255,.98)';
        ctx.fillText(sp.ch, 0, -size * 0.02);
        ctx.restore();
        ctx.globalAlpha = 1;
      }
    });
    ctx.restore();
  }

  // 游戏字：重字重 + 深色描边 + 立体投影 + 竖向渐变，做出「贴纸/糖果字」的观感
  gameText(str, cx, cy, size, o) {
    o = o || {};
    const fam = o.family || '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
    const y = cy + size * (o.vOff == null ? 0.36 : o.vOff);
    ctx.save();
    ctx.font = (o.italic ? 'italic ' : '') + (o.weight || 900) + ' ' + size + 'px ' + fam;
    ctx.textAlign = o.align || 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    // 外投影
    if (o.shadow !== false) {
      ctx.shadowColor = o.shadowColor || 'rgba(4,10,20,.55)';
      ctx.shadowBlur = o.shadowBlur == null ? Math.max(3, size * 0.34) : o.shadowBlur;
      ctx.shadowOffsetY = o.shadowY == null ? Math.max(1.5, size * 0.14) : o.shadowY;
    }
    // 描边 + 填充一次画完；o.tracking > 0 时逐字排布
    const paint = (txt, px) => {
      if (o.stroke) {
        ctx.lineWidth = o.stroke;
        ctx.strokeStyle = o.strokeColor || 'rgba(8,18,32,.92)';
        ctx.strokeText(txt, px, y);
      }
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      if (o.color) {
        ctx.fillStyle = o.color;
      } else {
        const g = ctx.createLinearGradient(0, y - size * 0.80, 0, y + size * 0.16);
        g.addColorStop(0, o.fillTop || '#ffffff');
        g.addColorStop(0.55, o.fillMid || o.fillTop || '#ffffff');
        g.addColorStop(1, o.fillBottom || '#ffd75e');
        ctx.fillStyle = g;
      }
      ctx.fillText(txt, px, y);
      // 顶部高光：错 1px 的浅色副本，像刻出来一样
      if (o.emboss) {
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = o.embossColor || 'rgba(255,255,255,.85)';
        ctx.fillText(txt, px, y - Math.max(1, size * 0.06));
        ctx.globalAlpha = 1;
      }
    };
    const track = o.tracking || 0;
    if (track > 0) {
      const chars = Array.from(String(str));
      const ws = chars.map(c => ctx.measureText(c).width);
      const al = o.align || 'center';
      let total = ws.reduce((a, b) => a + b, 0) + track * Math.max(0, chars.length - 1);
      let px = al === 'center' ? cx - total / 2 : (al === 'right' ? cx - total : cx);
      ctx.textAlign = 'left';
      chars.forEach((c, i) => { paint(c, px); px += ws[i] + track; });
    } else {
      paint(String(str), cx);
    }
    ctx.restore();
  }

  // 闯关小游戏风格立体按钮：底部厚边 + 渐变面 + 顶部高光 + 外投影，文字严格上下左右居中
  chunkyBtn(x, y, w, h, label, o) {
    const opt = o || {};
    const r = opt.radius == null ? Math.min(20, Math.max(10, h * 0.32)) : opt.radius;
    const edge = opt.edge == null ? Math.max(4, Math.round(h * 0.14)) : opt.edge;
    const face = h - edge;
    // 外投影：让按钮离开背景，不再像贴在纸上的色块
    if (opt.shadow !== false) {
      ctx.save();
      ctx.shadowColor = opt.soft ? 'rgba(198,108,76,.30)' : 'rgba(2,8,18,.45)';
      ctx.shadowBlur = opt.shadowBlur == null ? (opt.soft ? 10 : 8) : opt.shadowBlur;
      ctx.shadowOffsetY = opt.shadowY == null ? (opt.soft ? 5 : 4) : opt.shadowY;
      this.fillRound(x, y + edge, w, face, r, opt.soft ? 'rgba(214,132,102,.55)' : 'rgba(4,10,20,.75)');
      ctx.restore();
    } else if (edge > 0) {
      this.fillRound(x, y + edge, w, face, r, opt.edgeFill || 'rgba(6,12,22,.55)');
    }
    const g = ctx.createLinearGradient(x, y, x, y + face);
    const top = opt.top || '#ffe27a';
    const bottom = opt.bottom || '#f2a92c';
    g.addColorStop(0, top);
    g.addColorStop(0.46, opt.mid || top);
    g.addColorStop(1, bottom);
    this.fillRound(x, y, w, face, r, g);
    if (opt.gloss !== false) {
      const gh = Math.max(6, face * 0.46);
      const gg = ctx.createLinearGradient(x, y, x, y + gh);
      gg.addColorStop(0, 'rgba(255,255,255,.46)');
      gg.addColorStop(0.7, 'rgba(255,255,255,.14)');
      gg.addColorStop(1, 'rgba(255,255,255,0)');
      this.fillRound(x + 4, y + 3, w - 8, gh, Math.max(6, r - 4), gg);
    }
    if (opt.stroke !== false) this.strokeRound(x, y, w, face, r, opt.strokeColor || 'rgba(255,255,255,.90)', opt.lw || 2);
    // 底部内侧压暗，按钮才有体积感
    const dh = Math.max(5, face * 0.30);
    const dg = ctx.createLinearGradient(x, y + face - dh, x, y + face);
    dg.addColorStop(0, 'rgba(0,0,0,0)');
    dg.addColorStop(1, 'rgba(0,0,0,.20)');
    this.fillRound(x + 2, y + face - dh, w - 4, dh, Math.max(5, r - 2), dg);
    const lblSize = opt.size || 14;
    const ink = opt.color || C.ink;
    // 浅色字用深描边、深色字用浅描边，贴纸感才立得住
    const soft = opt.soft === true;
    const lightInk = /^#f|^#e|^#d|^rgba?\(2[0-5][0-9]/.test(String(ink).toLowerCase()) || ink === C.text;
    const lbl = this.fitLabel(label, w - (opt.icon ? lblSize * 2 : 0), lblSize);
    const inkOpt = {
      color: opt.gradient ? null : ink,
      fillTop: opt.fillTop, fillMid: opt.fillMid, fillBottom: opt.fillBottom,
      tracking: opt.tracking || 0,
      weight: 900,
      stroke: opt.textStroke == null ? (soft ? 0 : Math.max(0, lblSize * (lightInk ? 0.16 : 0.05))) : opt.textStroke,
      strokeColor: opt.textStrokeColor || (lightInk ? 'rgba(6,18,34,.78)' : 'rgba(255,246,220,.32)'),
      shadowColor: opt.textShadowColor || (soft ? 'rgba(150,80,55,.20)' : 'rgba(4,12,24,.40)'),
      shadowBlur: Math.max(1, lblSize * 0.14),
      shadowY: Math.max(1, lblSize * 0.08),
      emboss: opt.emboss === true
    };
    const cyTxt = y + face / 2 + (opt.textDY || 0);
    if (opt.icon) {
      // 图标 + 文字当成一个整体居中（不是各自居中），避免图标压字
      const isz = Math.round(lblSize * (opt.iconScale || 1.18));
      const gap = Math.round(lblSize * 0.34);
      const tw = this.measureGame(lbl, lblSize);
      const gw = isz + gap + tw;
      const sx = x + (w - gw) / 2;
      this.drawBtnIcon(opt.icon, sx + isz / 2, cyTxt, isz, opt.iconColor || ink);
      this.gameText(lbl, sx + isz + gap + tw / 2, cyTxt, lblSize, inkOpt);
    } else {
      this.gameText(lbl, x + w / 2, cyTxt, lblSize, inkOpt);
    }
  }

  // 量游戏字宽度（和 gameText 同字体同字重），给「图标+文字」整体居中用
  measureGame(str, size) {
    ctx.save();
    ctx.font = '900 ' + size + 'px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
    const w = ctx.measureText(String(str == null ? '' : str)).width;
    ctx.restore();
    return w;
  }

  // 按钮内的矢量图标：不依赖字体，小尺寸也清楚
  drawBtnIcon(kind, cx, cy, s, col) {
    const h = s / 2;
    ctx.save();
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = Math.max(1.4, s * 0.13);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (kind === 'replay') {
      ctx.beginPath();
      ctx.arc(cx, cy, h * 0.72, Math.PI * 0.66, Math.PI * 2.34);
      ctx.stroke();
      const ang = Math.PI * 0.66;
      const px = cx + Math.cos(ang) * h * 0.72;
      const py = cy + Math.sin(ang) * h * 0.72;
      ctx.beginPath();
      ctx.moveTo(px + h * 0.34, py - h * 0.34);
      ctx.lineTo(px - h * 0.26, py - h * 0.12);
      ctx.lineTo(px + h * 0.18, py + h * 0.28);
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'next') {
      ctx.beginPath();
      ctx.moveTo(cx - h * 0.44, cy - h * 0.66);
      ctx.lineTo(cx + h * 0.50, cy);
      ctx.lineTo(cx - h * 0.44, cy + h * 0.66);
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'check') {
      ctx.lineWidth = Math.max(1.8, s * 0.19);
      ctx.beginPath();
      ctx.moveTo(cx - h * 0.66, cy + h * 0.04);
      ctx.lineTo(cx - h * 0.16, cy + h * 0.52);
      ctx.lineTo(cx + h * 0.68, cy - h * 0.56);
      ctx.stroke();
    } else if (kind === 'flag') {
      ctx.beginPath();
      ctx.moveTo(cx - h * 0.40, cy - h * 0.78);
      ctx.lineTo(cx - h * 0.40, cy + h * 0.80);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - h * 0.36, cy - h * 0.72);
      ctx.lineTo(cx + h * 0.66, cy - h * 0.34);
      ctx.lineTo(cx - h * 0.36, cy + h * 0.06);
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'image') {
      this.strokeRound(cx - h * 0.82, cy - h * 0.68, h * 1.64, h * 1.36, h * 0.30, col, Math.max(1.3, s * 0.12));
      ctx.beginPath();
      ctx.arc(cx - h * 0.34, cy - h * 0.24, h * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - h * 0.68, cy + h * 0.56);
      ctx.lineTo(cx - h * 0.08, cy - h * 0.10);
      ctx.lineTo(cx + h * 0.22, cy + h * 0.22);
      ctx.lineTo(cx + h * 0.46, cy + h * 0.02);
      ctx.lineTo(cx + h * 0.70, cy + h * 0.56);
      ctx.stroke();
    } else if (kind === 'video') {
      this.strokeRound(cx - h * 0.86, cy - h * 0.64, h * 1.72, h * 1.28, h * 0.28, col, Math.max(1.3, s * 0.12));
      ctx.beginPath();
      ctx.moveTo(cx - h * 0.14, cy - h * 0.36);
      ctx.lineTo(cx + h * 0.40, cy);
      ctx.lineTo(cx - h * 0.14, cy + h * 0.36);
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'back') {
      ctx.beginPath();
      ctx.moveTo(cx + h * 0.34, cy - h * 0.62);
      ctx.lineTo(cx - h * 0.30, cy);
      ctx.lineTo(cx + h * 0.34, cy + h * 0.62);
      ctx.stroke();
    } else if (kind === 'share') {
      ctx.beginPath();
      ctx.moveTo(cx, cy + h * 0.68);
      ctx.lineTo(cx, cy - h * 0.62);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - h * 0.40, cy - h * 0.22);
      ctx.lineTo(cx, cy - h * 0.66);
      ctx.lineTo(cx + h * 0.40, cy - h * 0.22);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 小圆钮/圆角钮上的单字：严格居中
  glyphBtn(x, y, d, glyph, o) {
    const opt = o || {};
    const r = opt.radius ? Math.min(d / 2, opt.radius) : (opt.round === false ? d * 0.3 : d / 2);
    const g = ctx.createLinearGradient(x, y, x, y + d);
    g.addColorStop(0, opt.f1 || 'rgba(255,255,255,.22)');
    g.addColorStop(1, opt.f2 || 'rgba(255,255,255,.10)');
    ctx.save();
    ctx.shadowColor = 'rgba(2,8,18,.45)';
    ctx.shadowBlur = 7;
    ctx.shadowOffsetY = 3;
    this.fillRound(x, y + 3, d, d, r, 'rgba(4,10,20,.75)');
    ctx.restore();
    this.fillRound(x, y, d, d, r, g);
    if (opt.gloss !== false) {
      const gg = ctx.createLinearGradient(x, y, x, y + d * 0.5);
      gg.addColorStop(0, 'rgba(255,255,255,.40)');
      gg.addColorStop(1, 'rgba(255,255,255,0)');
      this.fillRound(x + 3, y + 3, d - 6, d * 0.44, Math.max(4, r - 3), gg);
    }
    this.strokeRound(x, y, d, d, r, opt.stroke || opt.strokeColor || 'rgba(255,255,255,.8)', opt.lw || 2);
    if (typeof opt.icon === 'function') {
      opt.icon(x + d / 2, y + d / 2, d * 0.50, opt.color || C.ink);
    } else {
      this.gameText(glyph, x + d / 2, y + d / 2 - 1, opt.size || Math.round(d * 0.44), {
        color: opt.color || C.ink,
        weight: 900,
        stroke: Math.max(0, (opt.size || Math.round(d * 0.44)) * 0.12),
        strokeColor: 'rgba(255,255,255,.5)',
        shadowColor: 'rgba(20,10,0,.35)',
        shadowBlur: 2,
        shadowY: 1
      });
    }
  }

  // 三个功能钮的手绘图标（不用文字，字太小认不出）
  drawToolIcon(kind, cx, cy, s, col) {
    ctx.save();
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(1.8, s * 0.16);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (kind === 'podium') {
      // 领奖台：三根高低柱 + 顶部一颗星
      const bw = s * 0.26, gapx = s * 0.10;
      const baseY = cy + s * 0.42;
      const hs = [s * 0.42, s * 0.66, s * 0.54];
      for (let k = 0; k < 3; k++) {
        const bx = cx - (bw * 1.5 + gapx) + k * (bw + gapx);
        this.fillRound(bx, baseY - hs[k], bw, hs[k], bw * 0.32, col);
      }
      // 星
      const sy = cy - s * 0.44, r1 = s * 0.18, r2 = s * 0.08;
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const ang = -Math.PI / 2 + k * Math.PI / 5;
        const rr = k % 2 === 0 ? r1 : r2;
        const px = cx + Math.cos(ang) * rr, py = sy + Math.sin(ang) * rr;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'note') {
      // 抖音 logo：音符做青/洋红错位，再压一层白，近似官方标的双色重影
      const drawNote = (dx, dy, fill) => {
        ctx.save();
        ctx.translate(dx, dy);
        ctx.fillStyle = fill;
        const headX = cx - s * 0.16, headY = cy + s * 0.26;
        ctx.beginPath();
        ctx.ellipse(headX, headY, s * 0.21, s * 0.16, -0.35, 0, Math.PI * 2);
        ctx.fill();
        this.fillRound(cx + s * 0.02, cy - s * 0.44, s * 0.11, s * 0.72, s * 0.05, fill);
        ctx.beginPath();
        ctx.moveTo(cx + s * 0.10, cy - s * 0.44);
        ctx.quadraticCurveTo(cx + s * 0.52, cy - s * 0.30, cx + s * 0.34, cy + s * 0.02);
        ctx.quadraticCurveTo(cx + s * 0.34, cy - s * 0.18, cx + s * 0.10, cy - s * 0.20);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };
      drawNote(-s * 0.11, -s * 0.08, '#25F4EE');
      drawNote(s * 0.11, s * 0.08, '#FE2C55');
      drawNote(0, 0, '#ffffff');
    } else if (kind === 'phone') {
      // 添加到桌面：小手机 + 右下角加号
      const pw = s * 0.62, ph = s * 0.98;
      const px = cx - pw / 2 - s * 0.04, py = cy - ph / 2 - s * 0.02;
      this.strokeRound(px, py, pw, ph, s * 0.16, col, Math.max(2, s * 0.10));
      this.fillRound(px + pw * 0.30, py + ph * 0.12, pw * 0.40, s * 0.045, s * 0.03, col);
      this.fillRound(px + pw * 0.38, py + ph * 0.86, pw * 0.24, s * 0.045, s * 0.03, col);
      // 加号徽标
      const bx = cx + s * 0.34, by = cy + s * 0.34, br = s * 0.27;
      ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = col; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = Math.max(1.5, s * 0.045); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(bx - br * 0.48, by); ctx.lineTo(bx + br * 0.48, by);
      ctx.moveTo(bx, by - br * 0.48); ctx.lineTo(bx, by + br * 0.48);
      ctx.lineWidth = Math.max(2, s * 0.10); ctx.lineCap = 'round';
      ctx.stroke();
    } else if (kind === 'gear') {
      // 齿轮：外环 + 八颗齿（线稿，不填充，浅底也清晰）
      const R = s * 0.46, rv = s * 0.35;
      ctx.beginPath();
      for (let k = 0; k <= 96; k++) {
        const a = Math.PI * 2 * k / 96;
        const rr2 = Math.cos(8 * a) > 0.30 ? R : rv;
        const px = cx + Math.cos(a) * rr2, py = cy + Math.sin(a) * rr2;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.moveTo(cx + s * 0.15, cy);
      ctx.arc(cx, cy, s * 0.15, 0, Math.PI * 2, true);
      ctx.fill('evenodd');
    }
    ctx.restore();
  }

  ellipsis(str, maxWidth, size) {
    const s = String(str || '');
    ctx.font = 'bold ' + size + 'px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif';
    if (ctx.measureText(s).width <= maxWidth) return s;
    let out = s;
    while (out.length > 1 && ctx.measureText(out + '…').width > maxWidth) out = out.slice(0, -1);
    return out + '…';
  }

  wrap(str, maxWidth, size) {
    const chars = Array.from(String(str || ''));
    const lines = [];
    let line = '';
    ctx.font = 'normal ' + size + 'px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif';
    for (const ch of chars) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = ch;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  // 按宽度截断，用于「3 行放不下」时收尾，避免出现半句
  ellipsize(str, maxWidth, size) {
    const chars = Array.from(String(str || ''));
    ctx.font = 'normal ' + size + 'px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif';
    let out = '';
    for (const ch of chars) {
      if (ctx.measureText(out + ch).width > maxWidth) break;
      out += ch;
    }
    return out || chars.slice(0, 1).join('');
  }

  // 正文里的道具名单独上色，避免玩家看漏“会扣道具”这件事
  richKeys() {
    return ['历史重演道具', '重演道具', '提示道具', '看视频获取', '道具'];
  }

  richWrap(str, maxWidth, size) {
    ctx.font = 'normal ' + size + 'px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif';
    const keys = this.richKeys().sort((a, b) => b.length - a.length);
    const chars = Array.from(String(str || ''));
    const tokens = [];
    for (let i = 0; i < chars.length;) {
      let hit = null;
      if (chars[i] !== '\n') {
        for (const k of keys) {
          if (chars.slice(i, i + k.length).join('') === k) { hit = k; break; }
        }
      }
      if (hit) { tokens.push({ t: hit, hl: true }); i += hit.length; }
      else { tokens.push({ t: chars[i], hl: false }); i += 1; }
    }
    const lines = [];
    let line = [], lw = 0;
    const push = () => { if (line.length) lines.push(line); line = []; lw = 0; };
    for (const tk of tokens) {
      if (tk.t === '\n') { push(); continue; }
      const parts = tk.hl ? [tk.t] : Array.from(tk.t);
      for (const p of parts) {
        const w = ctx.measureText(p).width;
        if (lw + w > maxWidth && line.length) push();
        const last = line[line.length - 1];
        if (last && last.hl === tk.hl) last.t += p; else line.push({ t: p, hl: tk.hl });
        lw += w;
      }
    }
    push();
    return lines;
  }

  richLine(segs, x, y, size, color, hlColor) {
    let cx = x;
    for (const seg of segs) {
      const wt = seg.hl ? 'bold' : 'normal';
      ctx.font = wt + ' ' + size + 'px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif';
      const w = ctx.measureText(seg.t).width;
      this.text(seg.t, cx, y, size, seg.hl ? hlColor : color, 'left', wt);
      cx += w;
    }
  }

  cartoonPanel(x, y, w, h, r, fill, stroke) {
    ctx.save();
    ctx.shadowColor = 'rgba(9,4,28,.45)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 4;
    this.fillRound(x, y + 3, w, h, r, 'rgba(16,7,42,.55)');
    ctx.restore();
    this.fillRound(x, y, w, h, r, fill || 'rgba(54,35,112,.94)');
    this.strokeRound(x, y, w, h, r, stroke || 'rgba\(255,255,255,\.34\)', 2);
    this.strokeRound(x + 3, y + 3, w - 6, h - 6, Math.max(2, r - 3), 'rgba(255,255,255,.10)', 1);
  }

  pill(x, y, w, h, label, opts) {
    const o = opts || {};
    this.fillRound(x, y, w, h, h / 2, o.fill || C.gold);
    this.strokeRound(x, y, w, h, h / 2, o.stroke || 'rgba(255,255,255,.72)', o.lw || 2);
    this.textM(label, x + w / 2, y + h / 2, o.size || 12, o.color || C.ink, 'center', 'bold');
  }

  iconBubble(x, y, d, icon, opts) {
    const o = opts || {};
    this.fillRound(x, y + 3, d, d, d / 2, 'rgba(16,7,42,.42)');
    this.fillRound(x, y, d, d, d / 2, o.fill || 'rgba(255,255,255,.14)');
    this.strokeRound(x, y, d, d, d / 2, o.stroke || 'rgba\(255,255,255,\.34\)', 2);
    this.textM(icon, x + d / 2, y + d / 2 + (o.dy || 0), o.iconSize || 18, o.color || C.text, 'center', 'bold', 0.5);
  }

  // 背景：深色行情屏，虚化的 K 线剪影 + 均线光带，不再是紫色底
  theme() { return STYLES[clamp((this.styleId || 1) - 1, 0, STYLES.length - 1)]; }

  // 界面色板：浅色主题统一走「白卡 + 深字 + 主题色」，深色主题保持原样
  ui() {
    const T = this.theme();
    if (T.light) return {
      light: true,
      panel: 'rgba(255,255,255,.97)',
      panel2: 'rgba(255,255,255,.80)',
      stroke: 'rgba(255,255,255,.98)',
      line: T.line || 'rgba(120,110,106,.12)',
      text: T.text, muted: T.muted, accent: T.accent, deep: T.deep,
      onAccent: T.onAccent || '#ffffff', gold: T.deep,
      red: T.up || '#E8402C', green: T.down || '#2E93CC',
      chip: T.chip || 'rgba(255,250,248,.94)',
      chart: T.chart || {
        panel: 'rgba(255,255,255,.99)', stroke: 'rgba(226,214,208,.95)',
        head: 'rgba(255,244,238,.92)', headText: 'rgba(96,86,80,.85)',
        axis: 'rgba(120,110,104,.80)', grid: 'rgba(120,110,104,.12)',
        plot: 'rgba(255,251,248,.96)', pane: 'rgba(252,246,242,.92)',
        dim: 'rgba(130,120,114,.75)', line: T.accent + '47',
        ma5: '#E09A2E', ma10: '#4C86CE', ma20: '#A25FC8',
      ma30: '#1B9C8B', ma60: '#E5853C', ma120: '#7B8794',
        up: T.up || '#E8402C', down: T.down || '#2E93CC',
        tag: 'rgba(255,196,120,.95)', tagInk: '#5A3212',
        box: 'rgba(255,255,255,.97)', boxText: '#4A4340'
      }
    };
    return {
      light: false,
      panel: 'rgba(18,30,50,.92)', panel2: 'rgba(255,255,255,.12)',
      stroke: 'rgba(255,255,255,.28)', line: 'rgba(255,255,255,.2)',
      text: C.text, muted: C.muted, accent: C.gold, deep: C.gold,
      onAccent: C.ink, gold: C.gold, red: C.red, green: C.green,
      chip: 'rgba(255,255,255,.14)'
    };
  }

  // 背景：一张重度虚化的实拍图 + 白纱 + 淡淡的“投资”元素（网格 / K 线 / 上涨箭头）
  bgCache() {
    if (!this._bgCache) this._bgCache = {};
    return this._bgCache;
  }

  themeBg() {
    const T = this.theme();
    if (!T.bg || !T.bg.img) return null;
    const cache = this.bgCache();
    const key = T.bg.img;
    if (cache[key] === undefined) {
      cache[key] = null;
      try {
        const pref = (typeof window !== 'undefined') ? '/' : '';
        const img = tt.createImage();
        img.onload = () => { cache[key] = img; if (this.styleId === T.id) this.draw(); };
        img.src = pref + 'assets/bg/' + key + '.jpg';
      } catch (e) {}
      return null;
    }
    return cache[key];
  }

  drawBackground() {
    const W = this.W, H = this.H;
    const T = this.theme();
    const bg = this.themeBg();
    const scrim = (T.bg && T.bg.scrim) || 'rgba(255,255,255,.30)';

    // 底：先铺主题浅色，图没加载好也不会闪黑
    const base = ctx.createLinearGradient(0, 0, W * 0.5, H);
    const bcol = (T.bg && T.bg.base) || ['#F4FBF8', '#DCEEE8'];
    base.addColorStop(0, bcol[0]); base.addColorStop(1, bcol[1]);
    ctx.fillStyle = base; ctx.fillRect(0, 0, W, H);

    if (bg && bg.width) {
      const scale = Math.max(W / bg.width, H / bg.height);
      const dw = bg.width * scale, dh = bg.height * scale;
      ctx.drawImage(bg, (W - dw) / 2, (H - dh) / 2 - H * 0.02, dw, dh);
    }

    // 白纱：保证浅色卡片与深色文字有足够对比
    ctx.fillStyle = scrim; ctx.fillRect(0, 0, W, H);
    if (T.bg && T.bg.tint) { ctx.fillStyle = T.bg.tint; ctx.fillRect(0, 0, W, H); }

    // 淡淡的投资元素：细网格 + K 线剪影 + 上涨折线
    ctx.save();
    ctx.strokeStyle = (T.bg && T.bg.grid) || (T.key === 'salt' ? 'rgba(14,107,98,.07)' : 'rgba(20,90,78,.06)');
    ctx.lineWidth = 1;
    for (let i = 1; i < 6; i++) { const y = H * i / 6; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    const seedRnd = (s) => { let x = s; return () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; }; };
    const rnd = seedRnd(2718);
    const bars = 26, bw = W / bars;
    let price = H * 0.62;
    ctx.globalAlpha = 0.5;
    for (let i = 0; i < bars; i++) {
      price = clamp(price + (rnd() - 0.5) * H * 0.02, H * 0.46, H * 0.78);
      const hh = H * (0.012 + rnd() * 0.03);
      const x = i * bw + bw * 0.3, body = bw * 0.4;
      const up = rnd() > 0.42;
      ctx.fillStyle = up ? 'rgba(232,64,44,.08)' : 'rgba(233,109,88,.08)';
      ctx.fillRect(x, price, body, hh);
    }
    ctx.globalAlpha = 1;

    // 上涨折线（右上角，轻轻带过）
    ctx.strokeStyle = (T.bg && T.bg.wave) || 'rgba(255,255,255,.55)';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(W * 0.52, H * 0.30);
    ctx.lineTo(W * 0.63, H * 0.24);
    ctx.lineTo(W * 0.72, H * 0.275);
    ctx.lineTo(W * 0.86, H * 0.19);
    ctx.stroke();
    ctx.restore();

    // 上下边缘压亮，让标题和底部工具浮起来（只做很淡的暖白，避免顶上一块死白）
    const topFade = ctx.createLinearGradient(0, 0, 0, H * 0.18);
    topFade.addColorStop(0, 'rgba(255,250,247,.26)');
    topFade.addColorStop(1, 'rgba(255,250,247,0)');
    ctx.fillStyle = topFade; ctx.fillRect(0, 0, W, H * 0.18);
    const botFade = ctx.createLinearGradient(0, H * 0.72, 0, H);
    botFade.addColorStop(0, 'rgba(255,255,255,0)');
    botFade.addColorStop(1, (T.bg && T.bg.bottom) || 'rgba(255,255,255,.46)');
    ctx.fillStyle = botFade; ctx.fillRect(0, H * 0.72, W, H * 0.28);
  }

  // ---- 品牌标：红底金色牛角的公牛（同一张图 = 小程序图标 = 页头标 = 开始页 logo） ----
  brandIcon() {
    if (this._brandIcon === undefined) {
      this._brandIcon = null;
      try {
        const pref = (typeof window !== 'undefined') ? '/' : '';
        const img = tt.createImage();
        img.onload = () => { this._brandIcon = img; this.draw(); };
        img.src = pref + 'assets/logo-bull.png';
      } catch (e) {}
    }
    return this._brandIcon;
  }

  drawLogoMark(cx, cy, S) {
    const img = this.brandIcon();
    ctx.save();
    if (img && img.width) {
      ctx.drawImage(img, cx - S / 2, cy - S / 2, S, S);
      ctx.restore();
      return;
    }
    // 图还没解码完的兜底，避免开屏空白
    ctx.translate(cx, cy);
    ctx.scale(S / 1024, S / 1024);
    const g = ctx.createLinearGradient(-512, -512, 512, 512);
    g.addColorStop(0, '#FF8E76'); g.addColorStop(0.45, '#EC3E2C'); g.addColorStop(1, '#A81C10');
    this.roundRect(-512, -512, 1024, 1024, 246); ctx.fillStyle = g; ctx.fill();
    ctx.fillStyle = '#FFC44E';
    ctx.beginPath(); ctx.moveTo(-250, -110); ctx.quadraticCurveTo(-420, -280, -290, -380); ctx.quadraticCurveTo(-330, -200, -140, -160); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(250, -110); ctx.quadraticCurveTo(420, -280, 290, -380); ctx.quadraticCurveTo(330, -200, 140, -160); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-250, 60);
    ctx.bezierCurveTo(-250, -160, -140, -230, 0, -230);
    ctx.bezierCurveTo(140, -230, 250, -160, 250, 60);
    ctx.bezierCurveTo(250, 300, 140, 360, 0, 360);
    ctx.bezierCurveTo(-140, 360, -250, 300, -250, 60);
    ctx.closePath();
    ctx.fillStyle = '#FFF6E6'; ctx.fill();
    ctx.strokeStyle = '#4A1008'; ctx.lineWidth = 34; ctx.stroke();
    ctx.fillStyle = '#330A04';
    ctx.beginPath(); ctx.ellipse(-100, 20, 58, 44, 0.12, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(100, 20, 58, 44, -0.12, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 200, 132, 96, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#5A160C'; ctx.fill();
    ctx.restore();
  }


  draw() {
    const W = this.W, H = this.H;
    ctx.clearRect(0, 0, W, H);
    this.drawBackground();

    this.hit = {};
    if (this.scene === 'start') {
      this.drawStart();
    } else if (this.scene === 'rank') {
      this.drawRankPage();
    } else if (this.scene === 'select' || !this.state) {
      this.drawSelect();
    } else {
      this.drawPlay();
    }

    if (this.idleTip && this.state && !this.result && this.scene === 'play') this.drawIdleTip();
    if (this.toast && Date.now() < this.toast.until) {
      const tw = Math.min(W - 60, 250);
      this.fillRound((W - tw) / 2, H - 132, tw, 26, 12, 'rgba(3,7,12,.94)');
      this.strokeRound((W - tw) / 2, H - 132, tw, 26, 12, 'rgba(255,255,255,.28)', 1);
      this.text(this.toast.text, W / 2, H - 125, 10, C.text, 'center');
    }
    if (this.error) this.drawError();
    if (this.busy && !this.state && !this.error) this.drawLoading();
    if (this.sidebar && this.sidebar.show) this.drawSidebar();
    if (this.settings) this.drawSettings();
    if (this.dialog) this.drawDialog();
  }

  // ---------- 选关页 ----------
  // 当前该打的关卡：第一个「已解锁且还没通关」的关；全通关则停在最后一关
  currentLevelIndex() {
    const n = this.levels.length;
    for (let i = 0; i < n; i++) {
      if (!this.levelUnlocked(i)) continue;
      if (Number(this.levels[i].plays || 0) <= 0) return i;
    }
    return Math.max(0, n - 1);
  }

  // 单关阶梯行：立体关卡按钮（左关号 + 关名星级 + 右状态），文字全部居中
  // 关卡名 4–20 字：先试单行，放不下改两行，超长末行省略
  wrapName(str, availW, size, weight, family, maxLines) {
    const mx = maxLines || 2;
    ctx.font = weight + ' ' + size + 'px ' + family;
    const s = String(str);
    if (ctx.measureText(s).width <= availW) return [s];
    const lines = [];
    let cur = '';
    for (const ch of s) {
      if (cur && ctx.measureText(cur + ch).width > availW) { lines.push(cur); cur = ch; }
      else cur += ch;
    }
    if (cur) lines.push(cur);
    if (lines.length <= mx) return lines;
    const out = lines.slice(0, mx);
    let last = out[mx - 1];
    while (last.length > 1 && ctx.measureText(last + '…').width > availW) last = last.slice(0, -1);
    out[mx - 1] = last + '…';
    return out;
  }

  drawChip(cx, cy, w, h, state, label, T) {
    const c = T.card.chip;
    const mode = c.mode;
    let col = c.col[state] || c.col.done;
    let bgc = c.bg[state];
    if (T.light && state === 'cur') { bgc = 'rgba(255,255,255,.96)'; col = T.deep || T.accent; }
    if (mode === 'bracket') {
      ctx.strokeStyle = col; ctx.lineWidth = 1.6;
      const x0 = cx - w / 2, y0 = cy - h / 2;
      ctx.beginPath(); ctx.moveTo(x0 + 5, y0); ctx.lineTo(x0, y0); ctx.lineTo(x0, y0 + h); ctx.lineTo(x0 + 5, y0 + h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x0 + w - 5, y0); ctx.lineTo(x0 + w, y0); ctx.lineTo(x0 + w, y0 + h); ctx.lineTo(x0 + w - 5, y0 + h); ctx.stroke();
      this.textM(label, cx, cy, 8.5, col, 'center', 'bold', 0.6);
    } else if (mode === 'candy') {
      this.fillRound(cx - w / 2, cy - h / 2, w, h, h / 2, bgc);
      this.strokeRound(cx - w / 2, cy - h / 2, w, h, h / 2, 'rgba(255,255,255,.35)', 1);
      this.textM(label, cx, cy, 9, col, 'center', 'bold', 0.4);
    } else if (mode === 'tag') {
      this.fillRound(cx - w / 2, cy - h / 2, w, h, 2, 'rgba(0,0,0,.28)');
      this.strokeRound(cx - w / 2, cy - h / 2, w, h, 2, col, 1);
      this.textM(label, cx, cy, 8.5, col, 'center', 'bold', 0.5);
    } else if (mode === 'seal') {
      this.fillRound(cx - w / 2, cy - h / 2, w, h, 2, c.bg[state]);
      this.textM(label, cx, cy, 9, col, 'center', 'bold', 0.5);
    } else {
      this.textM(label, cx, cy, 9, col, 'center', 'bold', 0.7);
    }
  }

  drawLevelRow(x, y, w, h, l, i, cur) {
    const T = this.theme();
    const locked = !this.levelUnlocked(i);
    const done = Number(l.plays || 0) > 0;
    const state = done ? 'done' : (locked ? 'locked' : 'cur');
    const isCur = state === 'cur' && !done;
    const stars = Number(l.bestStars || 0);
    const edge = T.card.edge;
    const face = h - edge;
    const r = Math.min(T.card.r, face / 2 - 2);

    // 投影（浅色主题靠柔和阴影浮起，不用厚底座）
    if (T.light) {
      ctx.save();
      ctx.shadowColor = T.card.shadow || 'rgba(20,70,60,.16)';
      ctx.shadowBlur = state === 'cur' ? 14 : 9;
      ctx.shadowOffsetY = state === 'cur' ? 5 : 3;
      this.fillRound(x, y, w, face, r, 'rgba(255,255,255,.9)');
      ctx.restore();
    } else if (edge > 0) {
      this.fillRound(x, y + edge, w, face, r, 'rgba(0,0,0,.55)');
    } else {
      this.fillRound(x, y + 3, w, face, r, 'rgba(0,0,0,.30)');
    }

    const fs = (T.light && state === 'cur') ? [T.accent, T.deep] : T.card.fill[state];
    const g = ctx.createLinearGradient(x, y, x, y + face);
    g.addColorStop(0, fs[0]); g.addColorStop(1, fs[1]);
    ctx.save();
    if (state === 'cur' && T.card.glow.cur) { ctx.shadowColor = T.accent; ctx.shadowBlur = T.card.glow.cur; }
    this.fillRound(x, y, w, face, r, g);
    ctx.restore();
    if (T.card.gloss) {
      const gh = Math.max(8, face * 0.42);
      const gg = ctx.createLinearGradient(x, y, x, y + gh);
      gg.addColorStop(0, 'rgba(255,255,255,.45)'); gg.addColorStop(1, 'rgba(255,255,255,0)');
      this.fillRound(x + 3, y + 3, w - 6, gh, Math.max(6, r - 3), gg);
    }
    this.strokeRound(x, y, w, face, r, (T.light && state === 'cur') ? 'rgba(255,255,255,.92)' : T.card.stroke[state], T.card.lw);

    // ---- 文字块：关名（1–2 行）+ 星级，整体居中；关号字面高度 = 整块高度 ----
    const padL = x + 12, slotR = x + 60;
    const tx = x + 68;
    const availW = w - (tx - x) - 8;
    const nameStr = String(l.name || ('第 ' + (i + 1) + ' 关'));
    const family = '"PingFang SC","Microsoft YaHei",sans-serif';
    // 字号自适应：4 字用大字，20 字自动收到小字塞进两行
    let ns2 = 14, lines = null, fbSize = 9.5, fbLines = null;
    for (const sz of [14, 13, 12, 11, 10.5, 10, 9.5]) {
      const r = this.wrapName(nameStr, availW, sz, 900, family);
      const cut = r.join('').indexOf('…') >= 0;
      fbSize = sz; fbLines = r;
      if (!cut) { ns2 = sz; lines = r; break; }
    }
    if (!lines) { ns2 = fbSize; lines = fbLines; }
    const lineH = ns2 * 1.14;
    const starSize = 9.5;
    const starH = starSize + 4;
    const blockH = lines.length * lineH + starH;
    const bottomReserve = 22;
    const textTop = y + Math.max(4, (face - bottomReserve - blockH) / 2 + 1);
    const blockBottom = textTop + blockH;

    // 关号：按墨迹实测对齐（名字上限 = 第一行字面顶，下限 = 星级字面底）
    const nameInkTop = textTop + lineH * 0.5 - 0.42 * ns2;
    const starCy = textTop + lines.length * lineH + starH / 2 - 1;
    const inkTop = nameInkTop, inkBottom = starCy + 0.36 * starSize;
    const numCy = (inkTop + inkBottom) / 2;
    const slotW = slotR - padL;
    if (locked) {
      this.textM('🔒', (padL + slotR) / 2, numCy, 15, T.light ? 'rgba(33,67,61,.32)' : 'rgba(255,255,255,.38)', 'center', 'normal', 0.5);
    } else {
      const numStr = String(i + 1);
      let ns = Math.min(Math.round((inkBottom - inkTop) / 0.72), Math.round(face * 0.66));
      ctx.font = T.num.weight + ' ' + ns + 'px ' + T.num.family;
      let nw = ctx.measureText(numStr).width * 1.06;
      if (nw > slotW) { ns = Math.max(16, Math.floor(ns * slotW / nw)); nw = ctx.measureText(numStr).width * 1.06; }
      ctx.save();
      if (T.num.glowBlur) { ctx.shadowColor = T.num.glow; ctx.shadowBlur = T.num.glowBlur; }
      ctx.translate(slotR - nw / 2, numCy);
      if (T.num.skew) ctx.transform(1, 0, T.num.skew, 1, 0, 0);
      const fillC = (T.light && state === 'cur') ? ['#FFFFFF', '#E6FFF6']
        : ((T.light && locked) ? ['rgba(33,67,61,.26)', 'rgba(33,67,61,.38)']
          : ((T.light && state === 'done') ? [T.accent, T.deep] : T.num.fill[state]));
      this.gameText(numStr, 0, 0, ns, {
        italic: false, weight: T.num.weight, family: T.num.family,
        stroke: T.num.stroke, strokeColor: T.num.strokeCol ? T.num.strokeCol[state] : null,
        fillTop: fillC[0], fillMid: null, fillBottom: fillC[1],
        shadowColor: T.light ? 'rgba(20,80,66,.18)' : 'rgba(2,8,18,.5)',
        shadowBlur: T.light ? 2 : 4, shadowY: T.light ? 1 : 2
      });
      ctx.restore();
    }

    // 关名
    const nameCol = (T.light && state === 'cur') ? '#FFFFFF' : ((T.light && locked) ? T.muted : T.card.nameCol[state]);
    const nameStroke = T.light ? 0 : 1.1;
    const nameStrokeCol = T.light ? null : (isCur ? 'rgba(8,18,32,.45)' : 'rgba(6,14,24,.6)');
    lines.forEach((ln, k) => {
      const ly = textTop + lineH * (k + 0.5);
      this.gameText(ln, tx, ly, ns2, {
        align: 'left', color: nameCol, weight: 900, stroke: nameStroke, strokeColor: nameStrokeCol,
        fillTop: null, shadowBlur: T.light ? 0 : 2, shadowY: 1, shadowColor: 'rgba(0,0,0,.35)'
      });
    });

    // 星级
    const starEmpty = state === 'cur' ? 'rgba(255,255,255,.45)' : ((T.light ? 'rgba(120,114,110,.26)' : ((T.star && T.star.off) || 'rgba(255,255,255,.22)')));
    const starOn = state === 'cur' ? '#FFE9A6' : ((T.light ? '#F0A32B' : ((T.star && T.star.on) || C.gold)));
    let sx = tx;
    for (let k = 0; k < 5; k++) {
      this.textM(k < stars ? '★' : '☆', sx, starCy, starSize, k < stars ? starOn : starEmpty, 'left', 'bold');
      sx += starSize + 1.2;
    }
    this.hit['lv:' + l.id] = { x, y, w, h };

    // 底部：左首次收益 / 解锁条件，右状态胶囊
    const chipW = 44, chipH = 16;
    const chipCx = x + w - 10 - chipW / 2, chipCy = y + face - 9 - chipH / 2;
    const label = locked ? '未解锁' : (done ? '已通关' : '开始');
    const by = chipCy;

    if (locked) {
      this.textM('通关第 ' + i + ' 关解锁', x + 12, by, 8, T.muted, 'left');
    } else if (l.firstReturn != null) {
      const first = l.firstReturn;
      this.textM('首次 ' + (first >= 0 ? '+' : '') + fmt(first) + '%', x + 12, by, 8.5,
        state === 'cur' ? 'rgba(255,255,255,.94)' : (T.light ? (first >= 0 ? '#E0574F' : '#2E93CC') : (isCur ? T.accent : (first >= 0 ? 'rgba(255,139,150,.92)' : 'rgba(120,200,255,.92)'))),
        'left', 'bold');
    }
    this.drawChip(chipCx, chipCy, chipW, chipH, state, label, T);
  }

  drawSelect() {
    const W = this.W, H = this.H;
    const T = this.theme();
    this.drawHeader(true);

    const sum = this.summary || {};
    const cash = Number(sum.cash || 10000);
    const pnl = Number(sum.totalPnl || 0);
    const pct = Number(sum.totalReturnPct || 0);
    const stars = Number(sum.totalStars || 0);
    let y = this.topPad + 50;

    // 资产条
    const barH = 66;
    const barR = T.bar.r || 18;
    ctx.save();
    ctx.shadowColor = T.light ? 'rgba(20,70,60,.16)' : 'rgba(3,8,16,.4)';
    ctx.shadowBlur = 12; ctx.shadowOffsetY = 4;
    this.fillRound(14, y, W - 28, barH, barR, T.bar.bottom);
    ctx.restore();
    const bg = ctx.createLinearGradient(14, y, 14, y + barH);
    bg.addColorStop(0, T.bar.top);
    bg.addColorStop(1, T.bar.bottom);
    this.fillRound(14, y, W - 28, barH, barR, bg);
    this.strokeRound(14, y, W - 28, barH, barR, T.bar.stroke, 1.4);
    const inkTxt = T.muted;
    this.fillRound(26, y + 8, 60, 14, 7, T.light ? 'rgba(232,64,44,.10)' : 'rgba(255,255,255,.12)');
    this.textM('总资产', 56, y + 15, 8, T.light ? T.accentText : inkTxt, 'center', 'bold');
    this.textM(fmt(cash), 26, y + 34, 23, T.light ? T.text : C.gold, 'left', 'bold');
    this.fillRound(26, y + 45, 112, 18, 9, T.light ? 'rgba(232,64,44,.08)' : 'rgba(255,216,77,.14)');
    const starTxt = '累计星级 ' + stars;
    ctx.font = 'bold 10px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif';
    const starTxtW = ctx.measureText(starTxt).width;
    const starX = 26 + Math.max(7, (112 - starTxtW - 13) / 2);
    this.textM(starTxt, starX, y + 54, 10, T.light ? T.accentText : 'rgba(255,216,77,.95)', 'left', 'bold');
    this.textM('★', starX + starTxtW + 1, y + 54, 12, '#FFB300', 'left', 'bold');
    this.textM((pct >= 0 ? '+' : '') + fmt(pct) + '%', W - 26, y + 24, 21,
      T.light ? (pct >= 0 ? '#E0574F' : '#2E93CC') : (pct >= 0 ? C.red : C.green), 'right', 'bold');
    this.textM('累计收益率', W - 26, y + 42, 7.5, T.muted, 'right');
    this.textM('投资 ' + (sum.runs || 0) + ' 次 · 累计收益 ' + (pnl >= 0 ? '+' : '') + fmt(pnl), W - 26, y + 57, 7.5,
      inkTxt, 'right', 'bold');
    y += barH + 10;

    // 模式双 pill
    const halfPill = (W - 28 - 8) / 2;
    const pillR = T.light ? 12 : 12;
    this.fillRound(14, y, halfPill, 24, pillR, T.accent);
    this.strokeRound(14, y, halfPill, 24, pillR, 'rgba(255,255,255,.9)', 1.6);
    this.textM('K 线模式 · 入门', 14 + halfPill / 2, y + 12, 9.5, T.onAccent || C.ink, 'center', 'bold');
    this.fillRound(14 + halfPill + 8, y, halfPill, 24, pillR, T.light ? 'rgba(255,255,255,.62)' : 'rgba(255,255,255,.08)');
    this.strokeRound(14 + halfPill + 8, y, halfPill, 24, pillR, T.light ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.16)', 1.2);
    this.textM('分时模式 · 敬请期待', 14 + halfPill + 8 + halfPill / 2, y + 12, 9.5, T.muted, 'center', 'bold');
    this.hit.modeFuture = { x: 14 + halfPill + 8, y, w: halfPill, h: 24 };
    y += 32;

    const total = this.levels.length || 0;
    const doneCount = this.levels.filter(l => Number(l.plays || 0) > 0).length;
    const cur = this.currentLevelIndex();

    // 进度条 + 「当前关卡」跳转钮
    const jw = 90, jh = 26;
    const barW = W - 28 - jw - 12 - 74;
    this.textM('进度 ' + doneCount + '/' + total, 16, y + jh / 2, 9, T.muted, 'left', 'bold');
    const pbX = 16 + 58, pbW = Math.max(30, barW - 58);
    this.fillRound(pbX, y + jh / 2 - 4, pbW, 8, 4, T.light ? 'rgba(46,49,56,.10)' : 'rgba(255,255,255,.12)');
    if (total > 0) {
      const pg = ctx.createLinearGradient(pbX, 0, pbX + pbW, 0);
      pg.addColorStop(0, T.accent); pg.addColorStop(1, T.deep || T.accent);
      ctx.save();
      if (T.light) { ctx.shadowColor = 'rgba(37,190,148,.45)'; ctx.shadowBlur = 6; }
      this.fillRound(pbX, y + jh / 2 - 4, Math.max(6, pbW * (doneCount / total)), 8, 4, pg);
      ctx.restore();
    }
    this.chunkyBtn(W - 14 - jw, y, jw, jh, '当前关卡 ' + (cur + 1) + ' >', {
      top: T.btn.top, bottom: T.btn.bottom, edge: T.btn.edge, radius: T.btn.r + 4, size: 9,
      color: T.btn.color, lw: 1.4, strokeColor: T.btn.strokeColor, gloss: T.btn.gloss
    });
    this.hit.jumpCurrent = { x: W - 14 - jw - 6, y: y - 5, w: jw + 10, h: jh + 12 };
    y += jh + 8;

    const perPage = 10;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    this.selectPage = clamp(this.selectPage || 0, 0, totalPages - 1);
    const page = this.selectPage;
    const start = page * perPage;
    const pageLevels = this.levels.slice(start, start + perPage);

    const navY = H - 42;
    const toolH = 60;
    const toolY = navY - toolH - 12;
    const listTop = y;
    const listBottom = toolY - 10;
    const gap = 8;
    const colW = (W - 28 - gap) / 2;
    const rowCount = Math.max(1, Math.ceil(pageLevels.length / 2));
    const cardH = clamp(Math.floor((listBottom - listTop - (rowCount - 1) * gap) / rowCount), 64, 108);
    const topOff = 0;

    pageLevels.forEach((l, k) => {
      const i = start + k;
      const col = k % 2;
      const row = Math.floor(k / 2);
      const cx = 14 + col * (colW + gap);
      const ry = listTop + topOff + row * (cardH + gap);
      this.drawLevelRow(cx, ry, colW, cardH, l, i, cur);
    });

    // 关卡不满一页时，空档放一块虚线占位，别留一大块空背景
    if (T.light && pageLevels.length < perPage) {
      const rowsUsed = Math.ceil(pageLevels.length / 2);
      const lastY = listTop + rowsUsed * (cardH + gap);
      const wmY2 = Math.min(toolY - 70, lastY + 62);
      if (wmY2 - lastY > 50) {
        const dh = 96, dy = wmY2 - 24;
        ctx.save();
        ctx.setLineDash([6, 5]);
        this.strokeRound(14, dy, W - 28, dh, 18, 'rgba(232,64,44,.28)', 1.6);
        ctx.setLineDash([]);
        ctx.restore();
        this.text('更多关卡制作中', W / 2, dy + dh / 2 - 5, 10, T.muted, 'center', 'bold');
      }
    }

    // 三个功能钮：图标 + 下方小字（配色随主题）
    const trio = (T.tools || []).map(t => [t.f1, t.f2, t.col, t.stroke]);
    const tools = [
      { id: 'board', icon: 'podium', label: '排行榜' },
      { id: 'follow', icon: 'note', label: '关注抖音' },
      { id: 'shortcut', icon: 'phone', label: '添加到桌面' }
    ];
    const d = 46, tgap = 12;
    const tw = tools.length * d + (tools.length - 1) * tgap;
    let txx = W - 22 - tw;
    tools.forEach((t, ti) => {
      const tc = trio[ti] || trio[0];
      ctx.save();
      ctx.shadowColor = T.light ? 'rgba(20,70,60,.20)' : 'rgba(2,8,18,.45)';
      ctx.shadowBlur = T.light ? 10 : 7;
      ctx.shadowOffsetY = T.light ? 4 : 3;
      this.glyphBtn(txx, toolY, d, '', {
        f1: tc[0], f2: tc[1], color: tc[2], strokeColor: tc[3], gloss: false, radius: 23,
        icon: (cx, cy, s, col) => this.drawToolIcon(t.icon, cx, cy, s, col)
      });
      ctx.restore();
      this.textM(t.label, txx + d / 2, toolY + d + 11, 7, T.muted, 'center', 'bold');
      this.hit[t.id] = { x: txx - 5, y: toolY - 5, w: d + 10, h: d + 22 };
      txx += d + tgap;
    });

    // 翻页
    if (totalPages > 1) {
      const bw = 76, bh = 30;
      const cy = navY - 4;
      const pageBtn = (bx, label, on) => this.chunkyBtn(bx, cy, bw, bh, label, {
        top: T.btn.top, bottom: T.btn.bottom, edge: T.btn.edge, radius: T.btn.r + 2,
        size: 10.5, color: on ? T.btn.color : (T.light ? 'rgba(33,67,61,.28)' : 'rgba(255,255,255,.32)'),
        strokeColor: T.btn.strokeColor, lw: 1.2, gloss: T.btn.gloss
      });
      pageBtn(14, '< 上一页', page > 0);
      if (page > 0) this.hit.pagePrev = { x: 10, y: cy - 4, w: bw + 8, h: bh + 8 };

      this.textM('第 ' + (page + 1) + ' / ' + totalPages + ' 页', W / 2, cy + bh / 2 - 1, 9.5, T.muted, 'center', 'bold');

      pageBtn(W - 14 - bw, '下一页 >', page < totalPages - 1);
      if (page < totalPages - 1) this.hit.pageNext = { x: W - 14 - bw - 4, y: cy - 4, w: bw + 8, h: bh + 8 };
    }
  }

  // ---------- 排行榜页面：首次通关 / 资金 / 星级 / 城市 / 好友 ----------
  openRank(tab) {
    this.scene = 'rank';
    this.board = { tab: tab || 0, scroll: 0 };
    this.rankScroll = 0;
    this.draw();
    this.request('/api/rank').then(r => { this.rank = r; this.draw(); }).catch(() => {});
  }

  boardRows(tab) {
    const r = this.rank || {};
    const b = r.boards || {};
    if (tab === 0) return (b.firstCash || []).map(x => ({
      t: x.nickname, a: x.avatar || '', v: fmt(x.cash), s: '首次 ' + (x.firstPct >= 0 ? '+' : '') + fmt(x.firstPct) + '% · ' + (x.stars || 0) + '★', me: x.isMe
    }));
    if (tab === 1) return (b.cash || r.cash || []).map(x => ({
      t: x.nickname, a: x.avatar || '', v: fmt(x.cash), s: (x.pnl >= 0 ? '+' : '') + fmt(x.pnl), me: x.isMe
    }));
    if (tab === 2) return (b.stars || r.stars || []).map(x => ({
      t: x.nickname, a: x.avatar || '', v: (x.stars || 0) + '★', s: (x.levels || 0) + ' 关满星', me: x.isMe
    }));
    if (tab === 3) return (b.city || []).map(x => ({
      t: x.city, v: fmt(x.cash), s: x.players + ' 位玩家 · 最高 ' + fmt(x.best)
    }));
    return (b.friends || []).map(x => ({
      t: x.nickname, a: x.avatar || '', v: fmt(x.cash), s: (x.pnl >= 0 ? '+' : '') + fmt(x.pnl), me: x.isMe
    }));
  }

  // 远程头像：加载一次后缓存，图没到先用首字占位
  avatarImg(url) {
    if (!url || typeof tt.createImage !== 'function') return null;
    if (!this._avatarCache) this._avatarCache = {};
    const cache = this._avatarCache;
    if (cache[url] === undefined) {
      cache[url] = null;
      try {
        const img = tt.createImage();
        img.onload = () => { cache[url] = img; if (this.scene === 'rank') this.draw(); };
        img.onerror = () => {};
        img.src = url;
      } catch (e) {}
      return null;
    }
    return cache[url];
  }

  drawUserAvatar(url, name, cx, cy, r) {
    const U = this.ui();
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    const img = this.avatarImg(url);
    if (img && img.width) {
      ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
    } else {
      ctx.fillStyle = U.light ? 'rgba(232,64,44,.14)' : 'rgba(255,255,255,.16)';
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      const ch = Array.from(String(name || '股'))[0] || '股';
      this.textM(ch, cx, cy, 11, U.light ? '#C8403A' : C.gold, 'center', 'bold');
    }
    ctx.restore();
    ctx.strokeStyle = U.light ? 'rgba(232,64,44,.28)' : 'rgba(255,255,255,.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 抖音授权头像昵称：只在排行榜页点按钮时触发，避免开局就弹授权框
  syncDouyinProfile() {
    if (this._profileSyncing) return;
    if (typeof tt.getUserInfo !== 'function') {
      this.showToast('当前版本拿不到抖音头像昵称');
      return;
    }
    this._profileSyncing = true;
    this.showToast('正在同步头像昵称…');
    try {
      tt.getUserInfo({
        withCredentials: false,
        success: res => {
          const info = (res && res.userInfo) || {};
          this.request('/api/profile', {
            method: 'POST',
            data: { nickname: info.nickName || info.nickname || '', avatar: info.avatarUrl || '' }
          }).then(() => this.request('/api/rank')).then(rk => {
            this.rank = rk;
            this._profileSyncing = false;
            this.showToast('头像昵称已同步');
            this.draw();
          }).catch(() => { this._profileSyncing = false; this.draw(); });
        },
        fail: () => {
          this._profileSyncing = false;
          this.showToast('没有拿到授权，先显示默认昵称');
          this.draw();
        }
      });
    } catch (e) {
      this._profileSyncing = false;
    }
  }

  drawRankPage() {
    const W = this.W, H = this.H;
    const t = this.topPad;
    const tab = (this.board && this.board.tab) || 0;
    const T = this.theme();
    const U = this.ui();
    const LT = U.light;

    this.chunkyBtn(12, t, 58, 34, '< 返回', LT ? {
      top: 'rgba(255,255,255,.99)', bottom: 'rgba(255,236,228,.99)', edge: 0, radius: 15, size: 11,
      color: U.deep, strokeColor: 'rgba(255,160,130,.8)', lw: 1.6, soft: true, textStroke: 0, gloss: false
    } : {
      top: 'rgba(64,96,134,.98)', bottom: 'rgba(32,52,78,.98)', edge: 4, radius: 13, size: 11,
      color: C.text, strokeColor: 'rgba(255,255,255,.30)', lw: 1.2
    });
    this.hit.rankBack = { x: 8, y: t - 4, w: 66, h: 42 };
    if (LT) {
      this.gameText('排行榜', 86, t + 17, 18, {
        align: 'left', fillTop: '#FF7A66', fillBottom: T.deep, stroke: 4.2, strokeColor: 'rgba(255,255,255,.98)',
        shadowColor: 'rgba(217,95,61,.26)', shadowBlur: 3, shadowY: 2
      });
      this.text('本周 ' + ((this.rank && this.rank.week) || ''), 87, t + 31, 8, U.muted);
    } else {
      this.gameText('排行榜', 78, t + 17, 17, { align: 'left', fillTop: '#ffffff', fillBottom: '#bfe0ff', stroke: 3.4, strokeColor: 'rgba(8,20,36,.9)' });
      this.text('本周 ' + ((this.rank && this.rank.week) || ''), 78, t + 23, 8, 'rgba(255,255,255,.5)');
    }

    // 右上角：同步抖音头像昵称（一次授权，榜单就显示头像+脱敏昵称）
    const sbw = 92, sbh = 24, sbx = W - 12 - sbw, sby = t + 8;
    this.fillRound(sbx, sby, sbw, sbh, 10, LT ? 'rgba(255,255,255,.96)' : 'rgba(255,255,255,.12)');
    this.strokeRound(sbx, sby, sbw, sbh, 10, LT ? 'rgba(232,64,44,.30)' : 'rgba(255,255,255,.26)', 1.2);
    this.textM('同步头像昵称', sbx + sbw / 2, sby + sbh / 2, 8.6, LT ? U.accent : C.gold, 'center', 'bold');
    this.hit.rankProfile = { x: sbx - 6, y: sby - 6, w: sbw + 12, h: sbh + 12 };

    const names = ['首次通关', '资金', '星级', '城市', '好友'];    const tw = (W - 24 - 6 * 4) / 5;
    names.forEach((n, i) => {
      const tx = 12 + i * (tw + 6);
      const on = i === tab;
      this.fillRound(tx, t + 44, tw, 28, 9, on ? (LT ? '#E8402C' : C.gold) : (LT ? 'rgba(255,255,255,.95)' : 'rgba(255,255,255,.10)'));
      if (on) this.strokeRound(tx, t + 44, tw, 28, 9, LT ? 'rgba(255,255,255,.95)' : 'rgba(255,255,255,.85)', 1.6);
      this.textM(n, tx + tw / 2, t + 58, 8.5, on ? (LT ? '#FFFFFF' : C.ink) : (LT ? U.text : 'rgba(255,255,255,.7)'), 'center', 'bold');
      this.hit['rTab:' + i] = { x: tx, y: t + 40, w: tw, h: 36 };
    });

    const rows = this.boardRows(tab);
    const listTop = t + 80;
    const listBot = H - 58;
    const rowH = 46;
    const viewH = listBot - listTop;
    const maxScroll = Math.max(0, rows.length * rowH - viewH);
    this.rankScroll = clamp(this.rankScroll || 0, 0, maxScroll);

    ctx.save();
    ctx.beginPath();
    ctx.rect(12, listTop, W - 24, viewH);
    ctx.clip();
    if (!rows.length) {
      this.text('还没有数据，先去打一局', W / 2, listTop + viewH / 2 - 6, 11, U.muted, 'center');
    }
    rows.forEach((row, i) => {
      const ry = listTop + i * rowH - this.rankScroll;
      if (ry + rowH < listTop - 10 || ry > listBot + 10) return;
      const top3 = i < 3;
      const bgc = row.me
        ? (LT ? 'rgba(232,64,44,.12)' : 'rgba(255,216,77,.16)')
        : (LT ? (i % 2 ? 'rgba(255,255,255,.72)' : 'rgba(255,255,255,.92)') : (i % 2 ? 'rgba(255,255,255,.045)' : 'rgba(255,255,255,.075)'));
      this.fillRound(12, ry + 3, W - 24, rowH - 6, 12, bgc);
      if (top3) this.strokeRound(12, ry + 3, W - 24, rowH - 6, 12, LT ? 'rgba(245,166,35,.6)' : 'rgba(255,216,77,.35)', 1.2);
      else if (LT) this.strokeRound(12, ry + 3, W - 24, rowH - 6, 12, 'rgba(255,255,255,.95)', 1);
      const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : String(i + 1);
      if (LT && top3) {
        const col = ['#F5B531', '#B9C6D6', '#D89B6A'][i];
        this.fillRound(18, ry + 12, 24, 24, 12, col);
        this.strokeRound(18, ry + 12, 24, 24, 12, 'rgba(255,255,255,.95)', 1.4);
        this.text(String(i + 1), 30, ry + 19, 12, '#FFFFFF', 'center', 'bold');
      } else {
        this.text(medal, 30, ry + (top3 ? 12 : 13), top3 ? 15 : 11, top3 ? (LT ? '#E09A2E' : C.gold) : U.muted, 'center', 'bold');
      }
      // 头像（拿不到就用昵称首字做圆形底），昵称已在服务端脱敏
      const hasAv = tab !== 3;
      if (hasAv) this.drawUserAvatar(row.a || '', row.t, 62, ry + 23, 11);
      this.text(this.ellipsis(row.t || '股友', W - 232, 12), hasAv ? 80 : 46, ry + 8, 12, row.me ? (LT ? U.deep : C.gold) : U.text, 'left', 'bold');
      this.text(row.s || '', hasAv ? 80 : 46, ry + 26, 8, U.muted);
      this.text(row.v || '', W - 20, ry + 13, 14, LT ? U.deep : C.gold, 'right', 'bold');
    });
    ctx.restore();

    // 空榜或人数少时，用淡logo当水印，别让下半屏空成白板
    if (LT && rows.length < 10) {
      const lastY = listTop + rows.length * rowH - this.rankScroll;
      const wmY = Math.min(H - 120, Math.max(lastY + 70, H * 0.66));
      ctx.save();
      ctx.globalAlpha = 0.12;
      this.drawLogoMark(W / 2, wmY, 120);
      ctx.restore();
      ctx.globalAlpha = 1;
      this.text('本周榜单每天 0 点刷新', W / 2, wmY + 82, 9, U.muted, 'center');
    }

    // 我的排名
    const allRows = rows;
    let mine = -1;
    allRows.forEach((x, i) => { if (x.me) mine = i; });
    const barY = H - 50;
    this.fillRound(12, barY, W - 24, 38, 12, LT ? 'rgba(255,255,255,.96)' : 'rgba(255,216,77,.12)');
    this.strokeRound(12, barY, W - 24, 38, 12, LT ? 'rgba(232,64,44,.30)' : 'rgba(255,216,77,.32)', 1.2);
    if (mine >= 0) {
      this.text('我的排名', 26, barY + 7, 9, U.muted);
      this.text('第 ' + (mine + 1) + ' 名 · ' + allRows[mine].v, 26, barY + 20, 11, LT ? U.deep : C.gold, 'left', 'bold');
    } else {
      this.text('本周还没上榜，打一局就上榜', 26, barY + 12, 10, U.muted);
    }
    this.text('共 ' + allRows.length + ' 位 · 前 100 名', W - 26, barY + 12, 8, U.muted, 'right');
  }

  // 设置：音乐 / 音效 / 版本号
  drawSettings() {
    const W = this.W, H = this.H;
    const U = this.ui();
    const LT = U.light;
    ctx.fillStyle = LT ? 'rgba(60,30,22,.42)' : 'rgba(3,7,12,.80)';
    ctx.fillRect(0, 0, W, H);
    const cw = Math.min(W - 44, 300);
    const ch = 266;
    const x = (W - cw) / 2, y = (H - ch) / 2;
    if (LT) {
      this.fillRound(x, y + 6, cw, ch, 22, 'rgba(217,95,61,.14)');
      this.fillRound(x, y, cw, ch, 22, 'rgba(255,255,255,.99)');
      this.strokeRound(x, y, cw, ch, 22, 'rgba(232,64,44,.28)', 2);
      this.gameText('设置', W / 2, y + 28, 19, {
        fillTop: '#FF7A66', fillBottom: U.deep, stroke: 4.4, strokeColor: 'rgba(255,255,255,.98)',
        shadowColor: 'rgba(217,95,61,.26)', shadowBlur: 3, shadowY: 2
      });
    } else {
      this.cartoonPanel(x, y, cw, ch, 20, 'rgba(16,27,46,.98)', 'rgba(255,255,255,.42)');
      this.gameText('设置', W / 2, y + 25, 18, { fillTop: '#ffffff', fillBottom: '#ffd75e', stroke: 3.6, strokeColor: 'rgba(8,20,36,.9)' });
    }

    const rows = [
      { key: 'bgm', label: '背景音乐', on: this.bgmOn },
      { key: 'sfx', label: '游戏音效', on: this.sfxOn }
    ];
    rows.forEach((r, i) => {
      const ry = y + 52 + i * 54;
      this.fillRound(x + 18, ry, cw - 36, 44, 12, LT ? 'rgba(255,255,255,.96)' : 'rgba(255,255,255,.08)');
      if (LT) this.strokeRound(x + 18, ry, cw - 36, 44, 12, 'rgba(255,186,160,.5)', 1);
      this.text(r.label, x + 34, ry + 14, 12, U.text, 'left', 'bold');
      const sw = 46, sx = x + cw - 34 - sw;
      this.fillRound(sx, ry + 11, sw, 22, 11, r.on ? (LT ? '#E8402C' : 'rgba(64,214,160,.9)') : (LT ? 'rgba(255,206,190,.75)' : 'rgba(255,255,255,.18)'));
      this.fillRound(sx + (r.on ? sw - 22 : 2), ry + 13, 18, 18, 9, '#FFFFFF');
      this.hit['set:' + r.key] = { x: sx - 10, y: ry + 2, w: sw + 20, h: 40 };
    });

    this.text('版本 ' + CONFIG.VERSION, x + 18, y + 164, 9, U.muted);
    this.text('历史形态训练，仅供娱乐', x + 18, y + 182, 9, U.muted);

    this.chunkyBtn(x + 18, y + ch - 54, cw - 36, 38, '关闭', LT ? {
      top: U.accent, bottom: U.deep, edge: 0, radius: 14, size: 13, color: U.onAccent,
      strokeColor: 'rgba(255,255,255,.9)', lw: 1.6, soft: true, textStroke: 0
    } : {
      top: '#ffe488', bottom: '#efa11f', edge: 5, radius: 14, size: 13, color: '#2a1a02'
    });
    this.hit.setClose = { x: x + 18, y: y + ch - 54, w: cw - 36, h: 38 };
  }

  // 开始页主旨条：「妖」印章 + 一句主张 + 一条上冲的主升浪
  drawMotto(top, light) {
    const W = this.W, T = this.theme();
    const x = 24, w = W - 48, h = 108;
    const c = light ? {
      fill: 'rgba(255,255,255,.94)', stroke: 'rgba(232,64,44,.24)',
      title: T.deep || '#A8200F', sub: 'rgba(46,49,56,.60)', shadow: 'rgba(120,32,20,.16)'
    } : {
      fill: 'rgba(9,20,36,.74)', stroke: 'rgba(255,214,140,.28)',
      title: '#FFD9A0', sub: 'rgba(255,255,255,.62)', shadow: 'rgba(0,0,0,.40)'
    };
    ctx.save();
    ctx.shadowColor = c.shadow; ctx.shadowBlur = 12; ctx.shadowOffsetY = 5;
    this.fillRound(x, top, w, h, 20, c.fill);
    ctx.restore();
    this.strokeRound(x, top, w, h, 20, c.stroke, 1.4);

    // 左上角小签：标明这是「主旨」，不是玩法说明
    this.fillRound(x + 18, top - 10, 64, 20, 10, '#E8402C');
    this.strokeRound(x + 18, top - 10, 64, 20, 10, 'rgba(255,255,255,.85)', 1);
    this.textM('本作主旨', x + 50, top, 9.5, '#FFFFFF', 'center', 'bold');

    // 印章：歪一点，像手盖上去的
    const ss = 46, sx = x + 22 + ss / 2, sy = top + 54;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-0.085);
    const sg = ctx.createLinearGradient(-ss / 2, -ss / 2, ss / 2, ss / 2);
    sg.addColorStop(0, '#F1553C');
    sg.addColorStop(1, '#9C1E12');
    this.fillRound(-ss / 2, -ss / 2, ss, ss, 12, sg);
    this.strokeRound(-ss / 2 + 2.5, -ss / 2 + 2.5, ss - 5, ss - 5, 9, 'rgba(255,226,170,.85)', 1.4);
    this.textM('妖', 0, 1, 27, '#FFFFFF', 'center', 'bold');
    ctx.restore();

    // 主张：主标一句，副标两句。正文与右上角的走势图分栏，中间留 10px 气道，避免字被图压住
    const tx = x + 22 + ss + 12;
    const gw = 40, gh = 56, gx = x + w - 16 - gw, gy = top + 24;
    const avail = gx - 10 - tx;
    const fitSize = (str, size) => {
      let s = size;
      ctx.font = 'normal ' + s + 'px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif';
      while (s > 8 && ctx.measureText(str).width > avail) s = Math.round((s - 0.2) * 10) / 10;
      return s;
    };
    this.text('复盘妖股，预演操盘', tx, top + 21, 20, c.title, 'left', 'bold');
    const l1 = '1999 年至今的妖股，一关一段';
    const l2 = '试试你的盘感能否把握住它';
    this.text(l1, tx, top + 54, fitSize(l1, 10), c.sub, 'left');
    this.text(l2, tx, top + 74, fitSize(l2, 10), c.sub, 'left');

    // 右上角一条上冲的主升浪：涨中有杀，末根拉高
    const pts = [[0, 0.88], [6, 0.66], [11, 0.74], [18, 0.48], [23, 0.57], [29, 0.30], [34, 0.17], [gw, 0.04]];
    const pp = pts.map(([dx, dy]) => [gx + dx, gy + gh * dy]);
    const ag = ctx.createLinearGradient(0, gy, 0, gy + gh);
    ag.addColorStop(0, 'rgba(232,64,44,.30)');
    ag.addColorStop(1, 'rgba(232,64,44,0)');
    ctx.beginPath();
    ctx.moveTo(pp[0][0], gy + gh);
    pp.forEach(([px, py]) => ctx.lineTo(px, py));
    ctx.lineTo(pp[pp.length - 1][0], gy + gh);
    ctx.closePath();
    ctx.fillStyle = ag;
    ctx.fill();
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(232,64,44,.95)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    pp.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.stroke();
    ctx.restore();
    const [lx, ly] = pp[pp.length - 1];
    ctx.beginPath(); ctx.arc(lx, ly, 3.6, 0, Math.PI * 2); ctx.fillStyle = '#FFC24D'; ctx.fill();
    ctx.beginPath(); ctx.arc(lx, ly, 1.5, 0, Math.PI * 2); ctx.fillStyle = '#FFFFFF'; ctx.fill();
  }

  drawStart() {
    const W = this.W, H = this.H;
    const t = this.topPad;
    const T = this.theme();
    const light = !!T.light;
    if (light) {
      // 标题区打一层白色柔光，压住背景里的吸管/高光，字才立得住
      const wg = ctx.createRadialGradient(W / 2, t + 120, 30, W / 2, t + 120, 360);
      wg.addColorStop(0, 'rgba(255,255,255,.66)');
      wg.addColorStop(0.45, 'rgba(255,255,255,.42)');
      wg.addColorStop(0.75, 'rgba(255,255,255,.14)');
      wg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = wg;
      ctx.fillRect(0, 0, W, H);
    }
    if (light) {
      this.drawLogoMark(W / 2, t + 58, 104);
    } else {
      this.text('🐮', W / 2 - 30, t + 24, 54, C.white, 'center');
    }
    if (light) {
      this.sticker(CONFIG.GAME_NAME, W / 2, t + 138, 46, {
        top: '#FF8E76', mid: '#EF4A32', bottom: '#AD2114',
        ring: T.deep, ringW: 12, whiteW: 7, wobble: 0.024, tracking: 2.4, gloss: false,
        shadowColor: 'rgba(120,24,12,.24)', shadowY: 4, shadowBlur: 8
      });
    } else {
      this.gameText(CONFIG.GAME_NAME, W / 2, t + 112, 40, {
        fillTop: '#ffffff', fillMid: '#ffe9a8', fillBottom: '#f0a52a',
        stroke: 7, strokeColor: 'rgba(5,14,28,.92)', shadowColor: 'rgba(2,8,18,.55)', shadowBlur: 10, shadowY: 4
      });
    }
    this.text('看 K 线做决策 · 涨跌自己判断', W / 2, t + (light ? 180 : 150), 11, light ? T.muted : 'rgba(255,255,255,.62)', 'center');

    if (light) {
      // 三段玩法做成一条路线：节点 + 箭头串联，不加卡片框
      const feats = [
        ['candle', '看 K 线'],
        ['target', '逐根决策'],
        ['coin', '复利闯关']
      ];
      const fw = (W - 56) / 3;
      const ny = t + 232;
      const nr = 19;
      const nodes = feats.map(([ic, txt], i) => ({ ic, txt, nx: 28 + fw / 2 + i * fw }));
      // 连线（虚线 + 箭头），画在节点下面
      for (let i = 0; i < nodes.length - 1; i++) {
        const x1 = nodes[i].nx + nr + 7, x2 = nodes[i + 1].nx - nr - 7;
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(232,64,44,.34)';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(x1, ny); ctx.lineTo(x2 - 4, ny); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(232,64,44,.42)';
        ctx.beginPath();
        ctx.moveTo(x2, ny); ctx.lineTo(x2 - 6, ny - 3.4); ctx.lineTo(x2 - 6, ny + 3.4);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      nodes.forEach(({ ic, txt, nx }) => {
        ctx.save();
        ctx.shadowColor = 'rgba(160,40,24,.18)';
        ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
        ctx.beginPath(); ctx.arc(nx, ny, nr, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,.96)'; ctx.fill();
        ctx.restore();
        ctx.beginPath(); ctx.arc(nx, ny, nr, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(232,64,44,.34)'; ctx.lineWidth = 1.6; ctx.stroke();
        const ix = nx, iy = ny;
        const ics = 0.8;
        if (ic === 'candle') {
          ctx.strokeStyle = T.deep; ctx.lineWidth = 1.7;
          ctx.beginPath(); ctx.moveTo(ix - 5, iy - 9); ctx.lineTo(ix - 5, iy + 9); ctx.stroke();
          this.fillRound(ix - 8, iy - 5, 6.5, 10, 2, T.accent);
          ctx.beginPath(); ctx.moveTo(ix + 5, iy - 10); ctx.lineTo(ix + 5, iy + 8); ctx.stroke();
          this.fillRound(ix + 2, iy - 2, 6.5, 7.5, 2, '#2EC49D');
        } else if (ic === 'target') {
          ctx.strokeStyle = T.deep; ctx.lineWidth = 1.7;
          ctx.beginPath(); ctx.arc(ix, iy, 7.5, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = T.accent;
          ctx.beginPath(); ctx.arc(ix, iy, 3.4, 0, Math.PI * 2); ctx.fill();
        } else {
          this.fillRound(ix - 7.5, iy - 7.5, 15, 15, 7.5, '#FFC24D');
          this.strokeRound(ix - 7.5, iy - 7.5, 15, 15, 7.5, T.deep, 1.4);
          this.text('¥', ix, iy - 4.4, 9.5, T.deep, 'center', 'bold');
        }
        this.text(txt, nx, ny + nr + 12, 10.5, T.deep, 'center', 'bold');
      });
    }

    // 主旨条：说清这游戏在练什么——复盘历史妖王，练一身捉妖盘感
    this.drawMotto(t + (light ? 356 : 186), light);

    // 「开始游戏」落到屏幕下 1/4，紧贴健康游戏忠告上方
    const bx = 40, bw = W - 80, by = light ? H - 248 : H * 0.46;
    this.chunkyBtn(bx, by, bw, 58, '开始游戏', light ? {
      top: T.accent, bottom: T.deep, edge: 0, radius: 20, size: 22, color: T.onAccent || '#ffffff',
      gradient: true, fillTop: '#FFFFFF', fillMid: '#FFF6F4', fillBottom: '#FFD8D0',
      tracking: 4, textStroke: 2.2, textStrokeColor: 'rgba(122,22,10,.55)',
      textShadowColor: 'rgba(90,16,6,.42)',
      strokeColor: T.btn.strokeColor, lw: 1.6, gloss: true
    } : {
      top: '#ffe488', bottom: '#efa11f', edge: 7, radius: 20, size: 22, color: '#2a1a02',
      tracking: 4
    });
    this.hit.startGame = { x: bx, y: by, w: bw, h: 58 };

    if (light) {
      this.fillRound(W / 2 - 108, by - 38, 216, 26, 13, 'rgba(255,255,255,.78)');
      this.strokeRound(W / 2 - 108, by - 38, 216, 26, 13, 'rgba(232,64,44,.18)', 1);
      this.text('本金 ¥10,000 · 收益复利', W / 2, by - 30, 9.5, T.muted, 'center');
    }

    // 健康游戏忠告
    const advice = [
      '健康游戏忠告',
      '抵制不良游戏，拒绝盗版游戏。',
      '注意自我保护，谨防受骗上当。',
      '适度游戏益脑，沉迷游戏伤身。',
      '合理安排时间，享受健康生活。'
    ];
    const py = H - 176;
    if (light) {
      this.fillRound(14, py, W - 28, 132, 16, 'rgba(255,255,255,.62)');
      this.strokeRound(14, py, W - 28, 132, 16, 'rgba(255,255,255,.92)', 1.2);
    } else {
      this.cartoonPanel(14, py, W - 28, 132, 14, 'rgba(255,255,255,.05)', 'rgba(255,255,255,.14)');
    }
    advice.forEach((line, i) => {
      this.text(line, W / 2, py + 12 + i * 20, i === 0 ? 10 : 9,
        light ? (i === 0 ? T.text : T.muted) : (i === 0 ? 'rgba(255,255,255,.72)' : 'rgba(255,255,255,.45)'),
        'center', i === 0 ? 'bold' : 'normal');
    });
    this.text('版本 ' + CONFIG.VERSION + ' · 历史形态训练，不构成投资建议', W / 2, H - 26, 8, light ? T.muted : 'rgba(255,255,255,.35)', 'center');
  }

  // ---------- 选关页 ----------

  drawRecordPanel(x, y, w, h, sum) {
    this.cartoonPanel(x, y, w, h, 14, 'rgba(18,30,50,.94)', 'rgba(255,255,255,.22)');
    this.text('我的战绩', x + 14, y + 8, 9, C.gold, 'left', 'bold');
    this.text('共 ' + (sum.runs || 0) + ' 次投资', x + w - 14, y + 9, 8, 'rgba(255,255,255,.5)', 'right');
    const cellW = (w - 28) / 2;
    const cells = [
      ['最高得分', sum.bestRunPct, sum.bestRunStars],
      ['首次投资得分', sum.firstRunPct, sum.firstRunStars]
    ];
    cells.forEach(([label, pct, stars], i) => {
      const cx = x + 14 + i * cellW;
      if (i) {
        ctx.strokeStyle = 'rgba(255,255,255,.14)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(cx - 6, y + 26); ctx.lineTo(cx - 6, y + h - 12); ctx.stroke();
      }
      this.text(label, cx, y + 28, 8, 'rgba(255,255,255,.55)');
      const has = pct != null;
      const col = !has ? 'rgba(255,255,255,.35)' : (pct >= 0 ? C.red : C.green);
      this.text(has ? (pct >= 0 ? '+' : '') + fmt(pct) + '%' : '—', cx, y + 40, 19, col, 'left', 'bold');
      this.text('★'.repeat(stars) + '☆'.repeat(5 - stars), cx, y + 66, 9, has ? C.gold : 'rgba(255,255,255,.2)', 'left');
    });
  }


  drawRankPanel(x, y, w, h) {
    this.cartoonPanel(x, y, w, h, 14, 'rgba(18,30,50,.94)', 'rgba(255,255,255,.22)');
    this.text('🏆 资金排行榜', x + 12, y + 9, 11, C.gold, 'left', 'bold');
    this.text('按累计总资产', x + w - 12, y + 10, 8, 'rgba(255,255,255,.45)', 'right');
    const rows = (this.rank.cash || []).slice(0, 3);
    if (!rows.length) {
      this.text('还没有人上榜，来抢第一', x + w / 2, y + h / 2, 10, 'rgba(255,255,255,.5)', 'center');
      return;
    }
    rows.forEach((r, i) => {
      const ry = y + 30 + i * 20;
      const medal = i === 0 ? '①' : i === 1 ? '②' : '③';
      this.text(medal, x + 12, ry, 10, i === 0 ? C.gold : 'rgba(255,255,255,.55)', 'left');
      this.text(this.ellipsis(r.nickname || '玩家', w - 150, 10), x + 28, ry, 10, r.isMe ? C.gold : C.text, 'left');
      this.text(fmt(r.cash), x + w - 74, ry, 10, C.gold, 'right', 'bold');
      this.text((r.pnl >= 0 ? '+' : '') + fmt(r.pnl), x + w - 12, ry, 9, r.pnl >= 0 ? C.red : C.green, 'right');
    });
  }

  drawLevelCard(x, y, w, h, l, i) {
    const stars = Number(l.bestStars || 0);
    const first = l.firstReturn;
    const best = l.bestReturn;
    const done = Number(l.plays || 0) > 0;
    const locked = !this.levelUnlocked(i);
    this.cartoonPanel(x, y, w, h, 13, locked ? 'rgba(10,18,32,.92)' : (done ? 'rgba(24,38,62,.95)' : 'rgba(14,24,40,.92)'), stars > 0 ? 'rgba(255,216,77,.42)' : 'rgba(255,255,255,.20)');
    this.pill(x + 8, y + 8, 42, 17, '第' + (i + 1) + '关', {
      fill: locked ? 'rgba(255,255,255,.10)' : (done ? C.gold : 'rgba(255,255,255,.16)'),
      color: locked ? C.dim : (done ? C.ink : C.text), size: 8
    });
    this.text(this.ellipsis(l.name || '', w - 46, 13), x + 9, y + 28, 13, locked ? C.dim : C.text, 'left', 'bold');
    // 卡片高度会随剩余空间变化，用比例定位，避免撑高后内容挤在上半截
    const starsY = y + Math.round(h * 0.45);
    const metaY = y + Math.round(h * 0.70);
    if (locked) {
      this.text('🔒', x + w - 20, y + Math.round(h * 0.28), 13, 'rgba(255,255,255,.55)');
      this.text('通关上一关后解锁', x + 9, y + Math.round(h * 0.60), 8, 'rgba(255,255,255,.42)');
      this.hit['lv:' + l.id] = { x, y, w, h };
      return;
    }
    let sx = x + 9;
    for (let k = 0; k < 5; k++) {
      this.text(k < stars ? '★' : '☆', sx, starsY, 14, k < stars ? C.gold : 'rgba(255,255,255,.22)', 'left', 'bold');
      sx += 15;
    }
    this.text('首次 ' + (first == null ? '—' : (first >= 0 ? '+' : '') + fmt(first) + '%'), x + 9, metaY, 8, 'rgba(255,255,255,.55)');
    const last = l.lastReturn;
    const lastCol = last == null ? 'rgba(255,255,255,.4)' : (last >= 0 ? '#ff8b96' : '#5fe3bf');
    this.text('最近 ' + (last == null ? '—' : (last >= 0 ? '+' : '') + fmt(last) + '%'), x + w - 9, metaY, 8, lastCol, 'right');
    if (done) this.text('已通关 · 重玩耗 1 重演', x + 9, metaY + 10, 7, 'rgba(255,216,77,.62)');
    this.hit['lv:' + l.id] = { x, y, w, h };
  }

  drawPlay() {    const W = this.W, H = this.H;
    const U = this.ui();
    this.drawHeader(false);

    let y = this.topPad + 46;
    if (this.cfg.announcement) {
      const lines = this.wrap(this.cfg.announcement, W - 54, 11).slice(0, 1);
      const h = lines.length * 15 + 10;
      if (U.light) {
        this.fillRound(14, y, W - 28, h, 10, 'rgba(255,255,255,.92)');
        this.strokeRound(14, y, W - 28, h, 10, 'rgba(255,255,255,.98)', 1);
      } else {
        this.cartoonPanel(14, y, W - 28, h, 10, 'rgba(255,255,255,.12)', 'rgba(255,255,255,.25)');
      }
      lines.forEach((l, i) => this.text(l, 26, y + 5 + i * 15, 11, U.light ? U.text : '#f2e9ff'));
      y += h + 6;
    }

    this.drawLevel(y);
    y += 48;

    this.drawIndicatorBar(y);
    y += 26;

    const chartH = clamp(H - y - 250, 240, 520);
    this.chartRect = { x: 14, y, w: W - 28, h: chartH };
    this.drawChartPro(14, y, W - 28, chartH);
    y += chartH + 7;

    y = this.drawStory(y);
    this.drawStats(y);
    this.drawItemDock(H - 50 - 54);

    this.text('历史形态训练，仅供娱乐，不构成投资建议。', W / 2, H - 13, 8, U.light ? U.muted : 'rgba(255,255,255,.38)', 'center');

    if (this.result) this.drawResult();
    if (this.storySheet) this.drawStorySheet();
  }

  // 关卡说明：只取后台的【关卡故事】，不再混入盘面提示
  drawStory(y) {
    const W = this.W;
    const U = this.ui();
    const st = this.state;
    if (!st) return y;
    const story = String(st.story || '');
    if (!story.trim()) return y; // 没写关卡故事就不占位，别留个空壳卡片
    const maxW = W - 48;
    const all = this.wrap(story, maxW, 10);
    const LIMIT = 3;
    const more = all.length > LIMIT;
    const storyLines = more ? all.slice(0, LIMIT) : all;
    if (more) {
      // 末行留出「全文」按钮的位置再收尾，避免文字被截断在半句上
      const last = storyLines[LIMIT - 1];
      storyLines[LIMIT - 1] = this.ellipsize(last, maxW - 34, 10) + '…';
    }
    const h = 24 + storyLines.length * 15;
    if (U.light) {
      this.fillRound(14, y, W - 28, h, 12, U.panel);
      this.strokeRound(14, y, W - 28, h, 12, 'rgba(255,255,255,.98)', 1.2);
    } else {
      this.cartoonPanel(14, y, W - 28, h, 12, 'rgba(12,21,38,.86)', 'rgba(255,255,255,.18)');
    }
    this.text('关卡说明', 24, y + 4, 9, U.accent, 'left', 'bold');
    let ty = y + 21;
    storyLines.forEach(l => { this.text(l, 24, ty, 10, U.light ? U.text : '#e9e1fb'); ty += 15; });
    this.hit = this.hit || {};
    if (more) {
      const bw = 40, bh = 16;
      const bx = 14 + W - 28 - 10 - bw, by = y + 3;
      this.fillRound(bx, by, bw, bh, 8, U.light ? 'rgba(232,64,44,.10)' : 'rgba(255,120,96,.18)');
      this.strokeRound(bx, by, bw, bh, 8, U.light ? 'rgba(232,64,44,.35)' : 'rgba(255,150,130,.45)', 0.8);
      this.textM('全文', bx + bw / 2, by + bh / 2, 9, U.light ? U.accent : '#ffb9a8', 'center', 'bold');
      this.hit.storyMore = { x: bx - 6, y: by - 6, w: bw + 12, h: bh + 12 };
      this.hit.storyCard = { x: 14, y, w: W - 28, h };
    }
    return y + h + 6;
  }

  // 关卡说明全文浮层：长故事 3 行放不下时，点「全文」看完整段落
  drawStorySheet() {
    const W = this.W, H = this.H;
    const st = this.state;
    if (!st) return;
    const U = this.ui();
    const story = String(st.story || '');
    const pw = W - 44, px = 22;
    const lines = this.wrap(story, pw - 32, 11);
    const lh = 17;
    let ph = 62 + lines.length * lh + 34;
    if (ph > H - 80) ph = H - 80;
    const py = Math.max(40, (H - ph) / 2);
    ctx.fillStyle = 'rgba(8,12,22,.52)';
    ctx.fillRect(0, 0, W, H);
    this.fillRound(px, py, pw, ph, 16, U.light ? '#ffffff' : 'rgba(18,28,48,.98)');
    this.strokeRound(px, py, pw, ph, 16, U.light ? 'rgba(232,64,44,.35)' : 'rgba(255,255,255,.25)', 1.2);
    this.text('关卡说明', px + 16, py + 14, 11, U.light ? U.accent : '#ffb9a8', 'left', 'bold');
    let ty = py + 38;
    const maxY = py + ph - 34;
    for (const l of lines) {
      if (ty > maxY) break;
      this.text(l, px + 16, ty, 11, U.light ? U.text : '#e9e1fb');
      ty += lh;
    }
    const bw = 96, bh = 30, bx = px + pw / 2 - bw / 2, by = py + ph - bh - 12;
    this.fillRound(bx, by, bw, bh, 15, U.light ? U.accent : '#E8402C');
    this.textM('知道了', bx + bw / 2, by + bh / 2, 11, '#ffffff', 'center', 'bold');
    this.hit = this.hit || {};
    this.hit.storySheetClose = { x: bx - 10, y: by - 10, w: bw + 20, h: bh + 20 };
  }

  drawHeader(inSelect) {
    const W = this.W;
    const t = this.topPad;
    const T = this.theme();

    if (inSelect) {
      const iconD = 52;
      this.drawLogoMark(14 + iconD / 2, t + iconD / 2 - 4, iconD);
      const tx = 14 + iconD + 10;
      const titleStyle = T.light
        ? { top: (T.hdr && T.hdr[0]) || T.deep || T.accent, bottom: (T.hdr && T.hdr[1]) || T.accent, stroke: 4.2, strokeCol: 'rgba(255,255,255,.96)' }
        : { top: T.title.fillTop, bottom: T.title.fillBottom, stroke: T.title.stroke, strokeCol: T.title.strokeColor };
      if (T.light) {
        this.gameText(CONFIG.GAME_NAME, tx, t + 16, 23, {
          align: 'left', color: T.deep, stroke: 4.2, strokeColor: 'rgba(255,255,255,.98)',
          shadowColor: 'rgba(16,84,70,.26)', shadowBlur: 3, shadowY: 2, weight: 900
        });
      } else {
        this.gameText(CONFIG.GAME_NAME, tx, t + 17, 21, {
          align: 'left', fillTop: titleStyle.top, fillBottom: titleStyle.bottom,
          stroke: titleStyle.stroke, strokeColor: titleStyle.strokeCol,
          family: T.title.family || SANS,
          weight: T.title.weight || 900,
          shadowColor: 'rgba(10,60,50,.30)', shadowBlur: 4, shadowY: 2
        });
      }
      this.text('选关 · 收益连续累计', tx, t + 32, 9, T.muted);
    } else {
      this.chunkyBtn(12, t, 66, 34, '< 返回', {
        top: T.btn.top, bottom: T.btn.bottom, edge: T.btn.edge, radius: T.btn.r + 4, size: 11,
        color: T.btn.color, strokeColor: T.btn.strokeColor, lw: 1.2, gloss: T.btn.gloss
      });
      this.hit.back = { x: 8, y: t - 4, w: 74, h: 42 };
      const titleX = T.light ? 96 : 78;
      this.gameText(CONFIG.GAME_NAME, titleX, t + 13, 16, {
        align: 'left', fillTop: T.title.fillTop, fillBottom: T.title.fillBottom,
        stroke: T.light ? 3.6 : T.title.stroke * 0.8, strokeColor: T.title.strokeColor,
        family: T.title.family || SANS,
        weight: T.title.weight || 900
      });
      const st0 = this.state;
      const live = st0 && st0.portfolio && st0.portfolio.equity != null ? st0.portfolio.equity : null;
      const cash = live != null ? live : Number(this.summary && this.summary.cash != null ? this.summary.cash : 10000);
      const allPct = (cash / 10000 - 1) * 100;
      this.text('总资产 ¥' + fmt(cash) + ' · 累计 ' + (allPct >= 0 ? '+' : '') + fmt(allPct) + '%', titleX, t + 28, 8, T.light ? T.muted : 'rgba(255,255,255,.55)');
    }

    const bw = 36;
    let bx = W - 10 - bw;
    // 齿轮：线稿图标，颜色跟随主题
    this.drawToolIcon('gear', bx + bw / 2, t + bw / 2 - 1, 21, T.light ? T.text : C.text);
    this.hit.settings = { x: bx - 2, y: t, w: bw + 4, h: bw };

    if (this.sidebar && this.sidebar.available) {
      bx -= 62;
      const active = this.sidebar.fromSidebar && !this.sidebar.claimed;
      this.pill(bx, t + 5, 56, 22, this.sidebar.claimed ? '已领取' : (active ? '领奖励' : '入口有奖'), {
        fill: active ? C.gold : 'rgba(255,255,255,.14)',
        color: active ? C.ink : C.text,
        size: 9,
        stroke: 'rgba(255,255,255,.35)'
      });
      this.hit.sidebar = { x: bx, y: t + 5, w: 56, h: 22 };
    }
  }

  drawLevel(y) {
    const W = this.W;
    const U = this.ui();
    const lv = this.state && this.state.level ? this.state.level : (this.levels[this.levelIndex] || null);
    const name = lv ? (lv.name || '') : '加载中';
    if (U.light) {
      this.fillRound(14, y, W - 28, 42, 14, U.panel);
      this.strokeRound(14, y, W - 28, 42, 14, 'rgba(232,64,44,.26)', 1.4);
    } else {
      this.cartoonPanel(14, y, W - 28, 42, 14, U.panel, U.stroke);
    }
    this.pill(22, y + 8, 70, 26, '第 ' + (this.levelIndex + 1) + ' 关', {
      fill: U.light ? '#E8402C' : U.accent, size: 11, color: U.onAccent, stroke: 'rgba(255,255,255,.9)'
    });
    this.text(this.ellipsis(name, W - 186, 14), 100, y + 12, 14, U.text, 'left', 'bold');
    const totalSteps = (this.state && this.state.totalFrames) || 5;
    const curStep = Math.min((this.state && this.state.frame) || 1, totalSteps);
    const text = '进度 ' + curStep + '/' + totalSteps;
    const pw2 = 62;
    this.pill(W - 14 - pw2, y + 11, pw2, 20, text, {
      fill: U.light ? 'rgba(255,255,255,.96)' : 'rgba(255,255,255,.14)', color: U.light ? U.deep : U.muted, size: 8.5,
      stroke: U.light ? 'rgba(232,64,44,.32)' : 'rgba(255,255,255,.28)'
    });
  }

  // ---------- 新版图表：3D K 线 + 指标副图 + 成交量 ----------

  drawChartPro(x, y, w, h) {
    const U = this.ui();
    const LT = U.light;
    const CP = LT ? Object.assign({}, U.chart) : {
      panel: 'rgba(11,20,36,.96)', stroke: 'rgba(255,255,255,.34)',
      head: 'rgba(255,255,255,.09)', headText: 'rgba(255,255,255,.72)',
      axis: 'rgba(150,168,198,.55)', grid: 'rgba(255,255,255,.055)',
      plot: 'rgba(7,14,26,.60)', pane: 'rgba(9,15,27,.72)',
      dim: 'rgba(160,178,210,.8)', line: 'rgba(247,201,72,.18)',
      ma5: 'rgba(247,201,72,.9)', ma10: 'rgba(110,168,255,.82)', ma20: 'rgba(190,120,255,.75)',
      ma30: 'rgba(78,206,184,.78)', ma60: 'rgba(238,152,88,.78)', ma120: 'rgba(158,172,196,.72)',
      up: '#ff4d5e', down: '#23C06B',
      tag: 'rgba(255,216,77,.92)', tagInk: '#2a1a02',
      box: 'rgba(9,4,26,.9)', boxText: 'rgba(255,255,255,.88)'
    };
    this._chartPal = CP;
    if (LT) {
      this.fillRound(x, y + 4, w, h, 18, 'rgba(80,36,28,.13)');
      this.fillRound(x, y, w, h, 18, CP.panel);
      this.strokeRound(x, y, w, h, 18, CP.stroke, 1.6);
    } else {
      this.cartoonPanel(x, y, w, h, 18, CP.panel, CP.stroke);
    }
    const st = this.state;
    const cs = st ? st.visible : [];
    if (!cs.length) {
      this.text('行情加载中…', x + w / 2, y + h / 2 - 8, 12, this.ui().muted, 'center');
      return;
    }
    // 图表内容裁到卡片圆角里：K 线、指标、网格、未来格子都不会溢出到卡片外
    const clipRound = (rx, ry, rw, rh, r) => {
      ctx.beginPath();
      ctx.moveTo(rx + r, ry);
      ctx.lineTo(rx + rw - r, ry);
      ctx.arcTo(rx + rw, ry, rx + rw, ry + r, r);
      ctx.lineTo(rx + rw, ry + rh - r);
      ctx.arcTo(rx + rw, ry + rh, rx + rw - r, ry + rh, r);
      ctx.lineTo(rx + r, ry + rh);
      ctx.arcTo(rx, ry + rh, rx, ry + rh - r, r);
      ctx.lineTo(rx, ry + r);
      ctx.arcTo(rx, ry, rx + r, ry, r);
      ctx.closePath();
      ctx.clip();
    };
    ctx.save();
    clipRound(x + 1, y + 1, w - 2, h - 2, 17);
    const n = cs.length;
    const histN = Math.min(st.historyN || 0, n);
    // 布局口径（用户指定）：
    //   左侧 3/4 = 盘前历史K线（固定不随跳数移动）；
    //   右侧 1/4 = 本关所有跳的 K 线，按“总跳根数”等分成格子，走一跳填一格，
    //              第 1 跳占 1/T，第 2 跳的 2 根占 2/T …… 依次贴着左边往后排。
    const stepBarsArr = (st.stepBars && st.stepBars.length) ? st.stepBars : [];
    const frameNo = Math.max(1, Number(st.frame) || 1);
    const totalJump = stepBarsArr.reduce((a, b) => a + (Number(b) || 0), 0) || 1;
    // 单轴口径：历史 + 全部跳的格子一次排开，走一格亮一格。
    // K 线、MA/BOLL、副图指标、成交量共用同一套横向坐标，所以指标会跟着 K 线一直延伸。
    const totalSlots = Math.max(1, histN + totalJump);
    const shownJump = Math.max(0, n - histN); // 已经走出来的跳根
    // 这一跳（刚走出来的）逐根长出来的动效范围
    const lastN = frameNo >= 2 && stepBarsArr[frameNo - 2] ? Number(stepBarsArr[frameNo - 2]) : 0;
    const jumpStart = Math.max(histN, n - lastN);
    const active = st.activeIndicator || '';
    const indMap = (st.ind && typeof st.ind === 'object') ? st.ind : null;
    const indOff = (st && st.indStart) || 0;
    const activeDef = (indMap && active) ? indMap[active] : null;
    const overlayDef = (activeDef && activeDef.type === 'overlay') ? activeDef : null;
    const vs = arr => (arr ? arr.slice(indOff, indOff + n) : []);
    const hasPane = activeDef ? activeDef.type === 'pane' : ['MACD', 'KDJ', 'RSI'].includes(active);
    // 默认主图是六条均线（5/10/20/30/60/120），一行放不下，图例区留两行；
    // BOLL/EXPMA 只有三条线，仍用单行。
    const maLegend = activeDef ? (activeDef.id === 'MA') : !(active === 'BOLL' || active === 'EXPMA');
    const topH = maLegend ? 26 : 15;
    const infoH = 14;
    const innerTop = y + 4 + topH + infoH;
    const innerH = h - (innerTop - y) - 6;
    // 主图与下方（副图/成交量）之间留一条操作带：买 / → 按钮放这里，不再压在 K 线上
    const opH = 24;
    const bodyH = innerH - opH;
    const paneH = hasPane ? Math.round(bodyH * 0.25) : 0;
    const mainH = hasPane ? Math.round(bodyH * 0.5) : Math.round((bodyH - 4) * 0.75);
    const volH = bodyH - mainH - paneH - (hasPane ? 8 : 4);
    const mainTop = innerTop;
    const mainBot = mainTop + mainH;
    this.chartMainBottom = mainBot;
    this.chartOpTop = mainBot;
    const paneTop = mainBot + opH;
    const volTop = hasPane ? paneTop + paneH + 4 : mainBot + opH;
    const volBot = volTop + volH;
    const padL = 34, padR = 8;
    const chartX = x + 2;
    const pw = w - padL - padR - 4;
    const slotW = pw / totalSlots;
    const cw = Math.max(2.2, Math.min(10, slotW * 0.62));
    const px = i => chartX + padL + (i + 0.5) * slotW;
    // 优先用服务端按整段真实行情算好的指标值（candle.ind），保证每一根都是“那一段的真实值”；
    // 老服务端没有 ind 时，退回用预热 K 线 + 已展示 K 线现算。
    const warm = (this.state.warmup || []);
    let all;
    if (cs.every(c => c && c.ind && c.ind.macd && c.ind.boll)) {
      const pick = k => cs.map(c => c.ind[k]);
      all = {
        ma5: pick('ma5'), ma10: pick('ma10'), ma20: pick('ma20'),
        ma30: pick('ma30'), ma60: pick('ma60'), ma120: pick('ma120'),
        ema12: pick('ema12'), ema26: pick('ema26'),
        macd: { dif: cs.map(c => c.ind.macd.dif), dea: cs.map(c => c.ind.macd.dea), hist: cs.map(c => c.ind.macd.hist) },
        kdj: { k: cs.map(c => c.ind.kdj.k), d: cs.map(c => c.ind.kdj.d), j: cs.map(c => c.ind.kdj.j) },
        rsi14: pick('rsi14'),
        boll: { mid: cs.map(c => c.ind.boll.mid), up: cs.map(c => c.ind.boll.up), low: cs.map(c => c.ind.boll.low) },
        volMa5: pick('volMa5'), volMa10: pick('volMa10')
      };
    } else {
      const allFull = IND.computeAll(warm.concat(cs));
      const off = warm.length;
      const tail = arr => arr.slice(off);
      all = {
        ma5: tail(allFull.ma5), ma10: tail(allFull.ma10), ma20: tail(allFull.ma20),
        ma30: tail(allFull.ma30), ma60: tail(allFull.ma60), ma120: tail(allFull.ma120),
        ema12: tail(allFull.ema12), ema26: tail(allFull.ema26),
        macd: { dif: tail(allFull.macd.dif), dea: tail(allFull.macd.dea), hist: tail(allFull.macd.hist) },
        kdj: { k: tail(allFull.kdj.k), d: tail(allFull.kdj.d), j: tail(allFull.kdj.j) },
        rsi14: tail(allFull.rsi14),
        boll: { mid: tail(allFull.boll.mid), up: tail(allFull.boll.up), low: tail(allFull.boll.low) },
        volMa5: tail(allFull.volMa5), volMa10: tail(allFull.volMa10)
      };
    }

    this.fillRound(x + 8, y + 3, w - 16, topH - 1, 6, CP.head);
    this.text('日线', x + 14, y + 4, 9, CP.headText, 'left', 'bold');
    const lastVal = arr => { for (let i = arr.length - 1; i >= 0; i--) if (arr[i] != null) return arr[i]; return null; };
    let legend;
    if (activeDef) {
      legend = activeDef.keys.map(k => [k.n, vs(activeDef.series[k.k]), k.c]);
    } else if (active === 'BOLL') {
      legend = [['UP', all.boll.up, CP.ma5], ['MID', all.boll.mid, CP.ma10], ['LOW', all.boll.low, CP.ma5]];
    } else if (active === 'EXPMA') {
      legend = [['EMA12', all.ema12, '#E5853C'], ['EMA26', all.ema26, '#3C9EA8']];
    } else {
      legend = [
        ['MA5', all.ma5, CP.ma5], ['MA10', all.ma10, CP.ma10], ['MA20', all.ma20, CP.ma20],
        ['MA30', all.ma30, CP.ma30], ['MA60', all.ma60, CP.ma60], ['MA120', all.ma120, CP.ma120]
      ];
    }
    // 指标数值：解锁后在图例上直接给当前值，不再只有一条线
    // 右上角留出「第几跳」徽标的位置，图例到那里就收，不再压字
    const total0 = Number(st.totalFrames || 1);
    const cur0 = Math.min(Number(st.frame) || 1, total0);
    const badgeW = 76;
    const legendMax = x + w - 12 - badgeW - 6;
    let lx2 = x + 40, ly = y + 5;
    legend.forEach(([label, arr, color], idx) => {
      // 四行以上自动折行：六条均线每行三条，第二行从「日线」下方起
      if (idx > 0 && idx % 3 === 0) { lx2 = x + 14; ly = y + 15; }
      const v = lastVal(arr);
      ctx.font = '7px -apple-system,BlinkMacSystemFont,sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = color;
      const txt = label + (v == null ? '' : ' ' + this.fmtIndNum(v));
      const tw = ctx.measureText(txt).width;
      if (lx2 + tw > legendMax) return;
      ctx.fillText(txt, lx2, ly);
      lx2 += tw + 7;
    });
    // 右上角：本关第几跳 / 这一跳几根（跟 K 线区分开，不再压住标题）
    const barsN0 = Number(stepBarsArr[cur0 - 1] || 0);
    const badgeTxt = '第' + cur0 + '/' + total0 + '跳' + (barsN0 ? ' · ' + barsN0 + '根' : '');
    const badgeX = x + w - 10 - badgeW;
    const badgeH = Math.min(15, topH - 2);   // 图例两行时徽标只占第一行，不跟着变高
    this.fillRound(badgeX, y + 3, badgeW, badgeH, 7, LT ? 'rgba(232,64,44,.10)' : 'rgba(255,255,255,.10)');
    this.textM(badgeTxt, badgeX + badgeW / 2, y + 3 + badgeH / 2, 7.4,
      LT ? 'rgba(160,90,66,.95)' : 'rgba(255,255,255,.72)', 'center', 'bold');

    // 第二行：开高低收 + 整跳涨跌幅在左，成交量在右 —— 都放在 K 线区域上方
    const lastC = cs[n - 1];
    const inkC = LT ? 'rgba(84,52,38,.92)' : 'rgba(255,255,255,.82)';
    const dimC = LT ? 'rgba(150,108,90,.85)' : 'rgba(255,255,255,.52)';
    if (lastC && this.cross == null) {
      const ohlc = '开 ' + fmt(lastC.open) + '  高 ' + fmt(lastC.high) + '  低 ' + fmt(lastC.low) + '  收 ' + fmt(lastC.close);
      this.text(ohlc, x + 14, y + topH + 2, 8, inkC, 'left');
      // 整跳涨跌幅：从这一跳之前那根的收盘算到这一跳最后一根的收盘，跨多根也按整体算
      let pctTxt = '';
      if (shownJump > 0) {
        const prevBar = cs[jumpStart - 1];
        const base = prevBar ? prevBar.close : cs[jumpStart].open;
        const pct = base ? (lastC.close / base - 1) * 100 : 0;
        pctTxt = (pct >= 0 ? '+' : '') + pct.toFixed(2) + '%';
        this.text(pctTxt, x + 14 + 214, y + topH + 2, 8.4,
          pct >= 0 ? (LT ? '#C8403A' : '#ff7d89') : (LT ? '#1F7A55' : '#5FE3A6'), 'left', 'bold');
      }
    }
    const volTxt = '量 ' + ((lastC && lastC.volume) ? (lastC.volume >= 10000 ? (lastC.volume / 10000).toFixed(2) + '万' : String(Math.round(lastC.volume))) : '—');
    if (this.cross == null) this.text(volTxt, x + w - 12, y + topH + 2, 7.6, dimC, 'right');
    this.fillRound(chartX + padL - 2, mainTop - 2, pw + 4, mainH + 4, 10, CP.plot);
    // 还没走到的格子铺一层浅色底，明确“这些 K 线还没发生”（只铺价格区，别压到卡片圆角）
    if (n < totalSlots) {
      const fx = chartX + padL + n * slotW;
      ctx.fillStyle = LT ? 'rgba(232,64,44,.045)' : 'rgba(255,255,255,.035)';
      ctx.fillRect(fx, mainTop, chartX + padL + pw - fx, Math.max(0, mainH));
    }

    let hi = -Infinity, lo = Infinity, vmax = 0;
    for (const c of cs) {
      hi = Math.max(hi, c.high); lo = Math.min(lo, c.low);
      vmax = Math.max(vmax, c.volume || 0);
    }
    if (overlayDef) {
      overlayDef.keys.forEach(k => {
        const arr = overlayDef.series[k.k] || [];
        for (let i = indOff; i < indOff + n && i < arr.length; i++) {
          const v = arr[i];
          if (v == null) continue;
          hi = Math.max(hi, v); lo = Math.min(lo, v);
        }
      });
    } else if (active === 'BOLL') {
      for (const v of all.boll.up.concat(all.boll.low)) {
        if (v == null) continue;
        hi = Math.max(hi, v); lo = Math.min(lo, v);
      }
    }
    const span = Math.max(0.01, hi - lo);
    hi += span * 0.07; lo -= span * 0.07;
    const py = v => mainTop + (hi - v) / (hi - lo) * mainH;
    this.geo = {
      x: chartX, padL, pw, n, mainTop, mainBot, mainH, hi, lo, volTop, volBot, volH,
      paneTop, paneH, headY: y, slotW, plotLeft: chartX + padL
    };

    // 主图横向网格与价格
    ctx.font = '9px -apple-system,BlinkMacSystemFont,sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let k = 0; k <= 4; k++) {
      const v = lo + (hi - lo) * k / 4;
      const yy = py(v);
      ctx.strokeStyle = CP.grid;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(chartX + padL, yy); ctx.lineTo(chartX + padL + pw, yy); ctx.stroke();
      ctx.fillStyle = CP.axis;
      ctx.fillText(v.toFixed(1), chartX + padL - 4, Math.max(mainTop + 7, Math.min(mainBot - 8, yy)));
    }
    ctx.textAlign = 'left';

    // 每一跳的边界：整段（含还没走到的格子）都标出来，看得出本关分成几跳
    let cumBars = histN;
    for (let i = 0; i < stepBarsArr.length - 1; i++) {
      cumBars += Number(stepBarsArr[i]) || 0;
      const bx = chartX + padL + cumBars * slotW;
      ctx.strokeStyle = CP.line;
      ctx.setLineDash && ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(bx, mainTop); ctx.lineTo(bx, volBot); ctx.stroke();
      ctx.setLineDash && ctx.setLineDash([]);
    }

    // 3D 蜡烛：高光、暗面、投影。决策窗口里的本跳 K 线按 kAnim 从开盘价逐渐长出来
    const animK = (this.kAnim == null) ? 1 : this.kAnim;
    const grow = 1 - Math.pow(1 - Math.max(0, Math.min(1, animK)), 3);
    const drawOne = (c, cx, width, alpha, growK, isLast, pyFn, baseY) => {
      const up = c.close >= c.open;
      const pyf = pyFn || py;
      // 一字板（涨停/跌停）开高低收同价，从 open 长出来没有长度，等于"啪"地出现。
      // 这里改成整根从上一根收盘价平移过来 + 淡入（外部已降 alpha），像跳空板砸进去。
      const gk = growK == null ? 1 : growK;
      const flat = baseY != null;
      const off = flat ? (baseY - pyf(c.close)) * (1 - gk) : 0;
      const pv = v => pyf(v) + off;
      const oy = flat ? pv(c.open) : pyf(c.open);
      const closeY = flat ? pv(c.close) : oy + (pyf(c.close) - oy) * gk;
      const highY = flat ? pv(c.high) : oy + (pyf(c.high) - oy) * gk;
      const lowY = flat ? pv(c.low) : oy + (pyf(c.low) - oy) * gk;
      const top = Math.min(oy, closeY);
      const bot = Math.max(oy, closeY);
      const bodyH = Math.max(1.6, bot - top);
      const light = LT ? (up ? '#F79B93' : '#84D3AE') : (up ? '#ff7d89' : '#5FE3A6');
      const mid = up ? CP.up : CP.down;
      const dark = LT ? (up ? '#BE3B33' : '#1F7A55') : (up ? '#a92438' : '#0B6B46');
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = up ? (LT ? 'rgba(200,64,58,.95)' : 'rgba(255,96,112,.9)') : (LT ? 'rgba(31,122,85,.95)' : 'rgba(35,192,107,.9)');
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx, Math.min(highY, lowY)); ctx.lineTo(cx, Math.max(highY, lowY)); ctx.stroke();
      ctx.shadowColor = up ? 'rgba(224,87,79,.28)' : 'rgba(47,163,107,.26)';
      ctx.shadowBlur = isLast ? 5 : 2;
      ctx.shadowOffsetY = 2;
      const grad = ctx.createLinearGradient(cx - width / 2, 0, cx + width / 2, 0);
      grad.addColorStop(0, light);
      grad.addColorStop(0.35, mid);
      grad.addColorStop(1, dark);
      ctx.fillStyle = grad;
      ctx.fillRect(cx - width / 2, top, width, bodyH);
      ctx.shadowBlur = 0;
      ctx.fillStyle = LT ? 'rgba(255,255,255,.42)' : 'rgba(255,255,255,.25)';
      ctx.fillRect(cx - width / 2, top, width, Math.min(2, bodyH));
      ctx.fillStyle = LT ? 'rgba(90,40,25,.14)' : 'rgba(0,0,0,.22)';
      ctx.fillRect(cx + width / 2 - 1, top, 1, bodyH);
      if (isLast) {
        ctx.strokeStyle = LT ? 'rgba(217,95,61,.95)' : 'rgba(247,201,72,.95)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(cx - width / 2 - 2, top - 2, width + 4, bodyH + 4);
      }
      ctx.restore();
    };
    // K 线：历史与已走出来的跳共用一条横轴，最新这一跳逐根长出来
    for (let i = 0; i < n; i++) {
      let gk = 1;
      if (lastN > 0 && i >= jumpStart) {
        gk = Math.max(0, Math.min(1, animK * lastN - (i - jumpStart)));
      }
      let baseY = null;
      let alpha = i < histN ? (LT ? 0.86 : 0.9) : 1;
      if (gk < 1 && i > 0) {
        const flatPx = Math.abs(py(cs[i].high) - py(cs[i].low));
        if (flatPx < 2.6) {
          baseY = py(cs[i - 1].close);          // 涨停/跌停一字板：从上一根收盘价滑过来
          alpha = alpha * (0.55 + 0.45 * gk);   // 同时淡入，避免"啪"地一下出现
        }
      }
      drawOne(cs[i], px(i), cw, alpha, gk, i === n - 1 && n > histN, py, baseY);
    }

    // 指标线：服务端算好整段序列，这里按可见区间切片直接画（可见多少根画多少根）
    const series = (vals, color, width, dash) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width || 1.1;
      if (dash && ctx.setLineDash) ctx.setLineDash(dash);
      ctx.beginPath();
      let started = false;
      const lim = Math.min(vals.length, n);
      for (let i = 0; i < lim; i++) {
        if (vals[i] == null) continue;
        const xx = px(i), yy = py(vals[i]);
        if (!started) { ctx.moveTo(xx, yy); started = true; } else ctx.lineTo(xx, yy);
      }
      ctx.stroke();
      ctx.restore();
    };
    const dots = (vals, color, r) => {
      ctx.fillStyle = color;
      const lim = Math.min(vals.length, n);
      for (let i = 0; i < lim; i++) {
        if (vals[i] == null) continue;
        ctx.beginPath();
        ctx.arc(px(i), py(vals[i]), r || 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    if (activeDef && activeDef.type === 'overlay') {
      activeDef.keys.forEach(k => {
        const arr = vs(activeDef.series[k.k]);
        if (k.kind === 'dot') dots(arr, k.c, 1.5);
        else series(arr, k.c, 1.3);
      });
    } else if (!activeDef) {
      // 老数据兜底：没有指标包时仍按老的 MA/BOLL/EXPMA 画
      if (active !== 'BOLL' && active !== 'EXPMA') {
        series(all.ma5, CP.ma5, 1.35);
        series(all.ma10, CP.ma10, 1.25);
        series(all.ma20, CP.ma20, 1.15);
        series(all.ma30, CP.ma30, 1.05);
        series(all.ma60, CP.ma60, 0.95);
        series(all.ma120, CP.ma120, 0.9);
      }
      if (active === 'EXPMA') {
        series(all.ema12, '#E5853C', 1.35);
        series(all.ema26, '#3C9EA8', 1.25);
      }
      if (active === 'BOLL') {
        series(all.boll.up, CP.ma5, 1.2);
        series(all.boll.mid, CP.ma10, 1.25);
        series(all.boll.low, CP.ma5, 1.2);
      }
    } else {
      // 选中副图指标时，主图保留 MA 作为参考
      series(all.ma5, CP.ma5, 1.2);
      series(all.ma10, CP.ma10, 1.1);
    }

    // 指标副图
    if (hasPane) {
      ctx.fillStyle = CP.pane;
      ctx.fillRect(chartX + padL - 2, paneTop, pw + 4, paneH);
      ctx.strokeStyle = CP.grid;
      ctx.beginPath(); ctx.moveTo(chartX + padL, paneTop); ctx.lineTo(chartX + padL + pw, paneTop); ctx.stroke();
    }
    if (activeDef && activeDef.type === 'pane') this.drawIndPane(chartX + padL, paneTop + 1, pw, paneH - 2, activeDef, vs, px, cw);
    else if (!activeDef && active === 'MACD') this.drawMacdPane(chartX + padL, paneTop + 1, pw, paneH - 2, all, px, cw);
    else if (!activeDef && active === 'KDJ') this.drawKdjPane(chartX + padL, paneTop + 1, pw, paneH - 2, all, px);
    else if (!activeDef && active === 'RSI') this.drawRsiPane(chartX + padL, paneTop + 1, pw, paneH - 2, all, px);

    // 成交量
    ctx.fillStyle = LT ? 'rgba(247,248,250,.94)' : 'rgba(9,15,27,.65)';
    ctx.fillRect(chartX + padL - 2, volTop, pw + 4, volH - 6);
    this.text('VOL', chartX + padL + 3, volTop + 1, 7.5, CP.dim);
    const volBase = volBot - 12;
    const volMax = Math.max(vmax, ...all.volMa10.filter(v => v != null), 1);
    const volY = v => volBase - (v / volMax) * (volH - 20);
    for (let i = 0; i < n; i++) {
      const c = cs[i];
      const cx = px(i);
      const vh = Math.max(1, (c.volume || 0) / volMax * (volH - 20));
      ctx.globalAlpha = i < histN ? 0.4 : 0.85;
      ctx.fillStyle = c.close >= c.open
        ? (LT ? 'rgba(224,87,79,.62)' : 'rgba(255,77,94,.55)')
        : (LT ? 'rgba(47,163,107,.60)' : 'rgba(35,192,107,.55)');
      ctx.fillRect(cx - cw / 2, volBase - vh, cw, vh);
    }
    ctx.globalAlpha = 1;
    const volSeries = (vals, color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < Math.min(vals.length, n); i++) {
        if (vals[i] == null) continue;
        const xx = px(i), yy = volY(vals[i]);
        if (!started) { ctx.moveTo(xx, yy); started = true; } else ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    };
    volSeries(all.volMa5, CP.ma5);
    volSeries(all.volMa10, CP.ma10);

    if (this.cross != null && this.cross >= 0 && this.cross < n) {
      this.drawCrosshair(cs, px, py, hi, lo);
      this.drawCrossIndTags(cs, px, all, activeDef, indOff, CP);
    }
    // 买 / 继续 钉在 K 线区右下角（压在图上，带背板，不占布局）
    this.drawActionButtons();

    ctx.fillStyle = CP.axis;
    ctx.font = '9px -apple-system,BlinkMacSystemFont,sans-serif';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.restore();
  }

  // 买 / 继续：钉在 K 线区域右下角，带一块半透明背板，压图但不压字
  drawActionButtons() {
    const st = this.state;
    if (!st) return;
    const g = this.geo;
    if (!g) return;
    const p = st.portfolio || { shares: 0 };
    const holding = Number(p.shares || 0) > 0;
    const finished = !!st.finished;
    // 最后一跳结算时服务端已按收盘价平仓，持仓状态用 finalHolding 记下来
    const holdingF = finished ? !!this.finalHolding : holding;
    // 最后一跳先静置一会儿，保证玩家一定看得见最后的形态，之后才放出按钮
    const holdLeft = finished ? Math.max(0, (this.finalHoldAt || 0) - Date.now()) : 0;
    const disabled = this.busy || !!this.result || holdLeft > 0;
    const U = this.ui();
    const LT = U.light;

    const bw = 30, bh = 15, gap = 6;
    const totalW = finished ? bw : bw * 2 + gap;
    const bx = g.plotLeft + g.pw - totalW - 8;
    // 落在 K 线区与指标区之间的操作带里：距 K 线底部 4px，按钮更扁，带更窄
    const by = g.mainBot + 4;

    // 不再垫背板：两个按钮直接落在操作带上
    // 买=红、卖=绿（全站统一）；请求中整组淡化，不再闪一层白
    const paintBuy = ['#F4725E', '#E0574F'];
    const paintSell = ['#5FCB86', '#2E9E5C'];
    if (disabled) { ctx.save(); ctx.globalAlpha = 0.55; }
    const face = (x0, paint, light) => {
      this.fillRound(x0 + 1, by + 2, bw, bh, 7, LT ? 'rgba(120,30,20,.14)' : 'rgba(10,4,28,.4)');
      if (light) this.fillRound(x0, by, bw, bh, 7, paint);
      else {
        const grd = ctx.createLinearGradient(x0, by, x0, by + bh);
        grd.addColorStop(0, paint[0]); grd.addColorStop(1, paint[1]);
        this.fillRound(x0, by, bw, bh, 7, grd);
      }
      this.strokeRound(x0, by, bw, bh, 7,
        light ? 'rgba(232,64,44,.32)' : 'rgba(255,255,255,.90)', 1.4);
    };

    if (finished) {
      // 最后一跳预览完：持仓只留「卖」，空仓只留「→」，再点一下才进结算
      face(bx, holdingF ? paintSell : paintBuy, false);
      this.textM(holdingF ? '卖' : '→', bx + bw / 2, by + bh / 2, holdingF ? 9.5 : 11,
        C.white, 'center', 'bold');
      if (!disabled) this.hit[holdingF ? 'sell' : 'skip'] = { x: bx - 2, y: by - 2, w: bw + 4, h: bh + 4 };
      if (disabled) ctx.restore();
      return;
    }

    face(bx, holding ? paintSell : paintBuy, false);
    this.textM(holding ? '卖' : '买', bx + bw / 2, by + bh / 2, 9.5,
      C.white, 'center', 'bold');
    if (!disabled) this.hit[holding ? 'sell' : 'buy'] = { x: bx - 2, y: by - 2, w: bw + 4, h: bh + 4 };

    const ax = bx + bw + gap;
    face(ax, LT ? 'rgba(255,244,241,.97)' : 'rgba(255,255,255,.14)', true);
    this.textM('→', ax + bw / 2, by + bh / 2, 11,
      LT ? '#E0574F' : C.text, 'center', 'bold');
    if (!disabled) this.hit.skip = { x: ax - 2, y: by - 2, w: bw + 4, h: bh + 4 };
    if (disabled) ctx.restore();
  }

  // 十字星：点/拖 K 线区，显示这一根的价格与日期
  drawCrosshair(cs, px, py, hi, lo) {
    const i = this.cross;
    const c = cs[i];
    if (!c) return;
    const P = this._chartPal || { tag: 'rgba(255,216,77,.92)', tagInk: '#2a1a02', box: 'rgba(9,4,26,.9)', boxText: 'rgba(255,255,255,.88)', axis: 'rgba(255,255,255,.55)' };
    const g = this.geo;
    const x = px(i);
    ctx.strokeStyle = P.axis;
    ctx.lineWidth = 1;
    ctx.setLineDash && ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.moveTo(x, g.mainTop); ctx.lineTo(x, g.volBot); ctx.stroke();
    const cy = py(c.close);
    ctx.beginPath(); ctx.moveTo(g.x + g.padL, cy); ctx.lineTo(g.x + g.padL + g.pw, cy); ctx.stroke();
    ctx.setLineDash && ctx.setLineDash([]);

    // 价格标签默认贴在左侧刻度轴上，不再挡住右侧最新几根 K 线
    const tagW = 40, tagH = 15;
    const tagX = g.x + 3;
    this.fillRound(tagX, cy - tagH / 2, tagW, tagH, 4, P.tag);
    this.text(c.close.toFixed(2), tagX + tagW / 2, cy - 7, 8, P.tagInk, 'center', 'bold');

    // 顶部信息块：只留开高低收，日期不显示（位置让给行情数字）
    const up = c.close >= c.open;
    const pct = ((c.close - c.open) / (c.open || 1) * 100);
    const boxW = Math.min(g.pw, 236);
    const boxH = 22;
    const bx = clamp(x - boxW / 2, g.x + g.padL, g.x + g.padL + g.pw - boxW);
    this.fillRound(bx, g.mainTop + 3, boxW, boxH, 6, P.box);
    this.strokeRound(bx, g.mainTop + 3, boxW, boxH, 6, 'rgba(217,95,61,.35)', 1);
    this.text('开' + c.open.toFixed(2) + ' 高' + c.high.toFixed(2) + ' 低' + c.low.toFixed(2) + ' 收' + c.close.toFixed(2), bx + 6, g.mainTop + 9, 8, P.boxText);
    this.text((up ? '+' : '') + pct.toFixed(2) + '%', bx + boxW - 8, g.mainTop + 8, 9, up ? '#E0574F' : '#2E93CC', 'right', 'bold');
  }

  // 十字星落在哪根，就在副图/成交量上贴着标出这根的值
  drawCrossIndTags(cs, px, all, activeDef, indOff, CP) {
    const g = this.geo;
    const i = this.cross;
    const c = cs[i];
    if (!g || !c) return;
    const tag = (text, yTop) => {
      if (!text) return;
      ctx.font = '7.5px -apple-system,BlinkMacSystemFont,sans-serif';
      const w = ctx.measureText(text).width + 10;
      let x = px(i) + 4;
      const maxX = g.x + g.padL + g.pw - w - 2;
      if (x > maxX) x = Math.max(g.x + g.padL + 2, px(i) - w - 4);
      this.fillRound(x, yTop, w, 13, 4, CP.box);
      this.textM(text, x + 5, yTop + 6.5, 7.5, CP.boxText, 'left');
    };
    const vol = Number(c.volume) || 0;
    let volLine = '量 ' + (vol >= 10000 ? (vol / 10000).toFixed(2) + '万' : String(Math.round(vol)));
    const m5 = all && all.volMa5 ? all.volMa5[i] : null;
    const m10 = all && all.volMa10 ? all.volMa10[i] : null;
    if (m5 != null) volLine += '  MA5 ' + this.fmtIndNum(m5);
    if (m10 != null) volLine += '  MA10 ' + this.fmtIndNum(m10);
    tag(volLine, g.volTop + 3);
    if (activeDef && activeDef.type === 'pane' && g.paneH > 0) {
      const parts = activeDef.keys.map(k => {
        const arr = (activeDef.series && activeDef.series[k.k]) || [];
        const v = arr[indOff + i];
        return k.n + ' ' + (v == null ? '—' : this.fmtIndNum(v));
      });
      tag(parts.join('  '), g.paneTop + 3);
    }
  }

  // 通用副图：按指标元数据画线/柱，自动缩放（固定区间的指标用元数据 range）
  fmtIndNum(v) {
    const a = Math.abs(v);
    if (a >= 1e8) return (v / 1e8).toFixed(2) + '亿';
    if (a >= 1e4) return (v / 1e4).toFixed(2) + '万';
    if (a >= 1000) return v.toFixed(0);
    return Number(v).toFixed(2);
  }

  drawIndPane(x, y, w, h, def, vs, px, cw) {
    const P = this._chartPal || {};
    const LT = this.ui().light;
    const vals = {};
    def.keys.forEach(k => { vals[k.k] = vs(def.series[k.k]); });
    const lim = (this.geo && this.geo.n) || 0;
    let a = Infinity, b = -Infinity;
    def.keys.forEach(k => {
      for (const v of vals[k.k]) {
        if (v == null) continue;
        if (v < a) a = v;
        if (v > b) b = v;
      }
    });
    // 固定区间（KDJ/RSI 等 0~100）只作为基准：真实值越界时自动撑开，别把 J 值削掉
    if (def.range && isFinite(a) && isFinite(b)) { a = Math.min(def.range[0], a); b = Math.max(def.range[1], b); }
    else if (def.range) { a = def.range[0]; b = def.range[1]; }
    else if (def.zero) { a = Math.min(a, 0); b = Math.max(b, 0); }
    if (!isFinite(a) || !isFinite(b) || a === b) { a = (isFinite(a) ? a : 0) - 1; b = (isFinite(b) ? b : 0) + 1; }
    const pad = 4;
    const py = v => y + h - pad - (v - a) / (b - a) * (h - pad * 2);
    const zeroY = def.zero && a < 0 && b > 0 ? py(0) : null;
    if (zeroY != null) {
      ctx.strokeStyle = P.grid || 'rgba(255,255,255,.18)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, zeroY); ctx.lineTo(x + w, zeroY); ctx.stroke();
    }
    def.keys.forEach(k => {
      if (k.kind === 'bar') {
        const base = zeroY == null ? y + h - pad : zeroY;
        for (let i = 0; i < Math.min(vals[k.k].length, lim); i++) {
          const v = vals[k.k][i];
          if (v == null) continue;
          const yy = py(v);
          ctx.fillStyle = v >= 0
            ? (LT ? 'rgba(224,87,79,.62)' : 'rgba(255,77,94,.72)')
            : (LT ? 'rgba(47,163,107,.6)' : 'rgba(35,192,107,.72)');
          ctx.fillRect(px(i) - cw / 2, Math.min(yy, base), Math.max(2, cw), Math.max(1, Math.abs(base - yy)));
        }
      } else {
        ctx.strokeStyle = k.c; ctx.lineWidth = 1.1;
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < Math.min(vals[k.k].length, lim); i++) {
          const v = vals[k.k][i];
          if (v == null) continue;
          const xx = px(i), yy = py(v);
          if (!started) { ctx.moveTo(xx, yy); started = true; } else ctx.lineTo(xx, yy);
        }
        ctx.stroke();
      }
    });
    // 区间上下界小字
    ctx.fillStyle = P.axis || 'rgba(255,255,255,.5)';
    ctx.font = '7px -apple-system,BlinkMacSystemFont,sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.fmtIndNum(b), x - 3, y + pad + 6);
    ctx.fillText(this.fmtIndNum(a), x - 3, y + h - pad - 6);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
  }

  drawMacdPane(x, y, w, h, all, px, cw) {
    const P = this._chartPal || {};
    const LT = this.ui().light;
    const dif = all.macd.dif, dea = all.macd.dea, hist = all.macd.hist;
    const lim = (this.geo && this.geo.n) || hist.length;
    let maxAbs = 0.01;
    for (const v of dif.concat(dea, hist)) if (v != null) maxAbs = Math.max(maxAbs, Math.abs(v));
    const zero = y + h / 2;
    const py = v => zero - v / maxAbs * (h / 2 - 3);
    ctx.strokeStyle = P.grid || 'rgba(255,255,255,.18)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, zero); ctx.lineTo(x + w, zero); ctx.stroke();
    for (let i = 0; i < Math.min(hist.length, lim); i++) {
      if (hist[i] == null) continue;
      const cx = px(i);
      const yy = py(hist[i]);
      ctx.fillStyle = hist[i] >= 0
        ? (LT ? 'rgba(224,87,79,.62)' : 'rgba(255,77,94,.72)')
        : (LT ? 'rgba(47,163,107,.6)' : 'rgba(35,192,107,.72)');
      ctx.fillRect(cx - cw / 2, Math.min(yy, zero), cw, Math.max(1, Math.abs(zero - yy)));
    }
    const line = (vals, color) => {
      ctx.strokeStyle = color; ctx.lineWidth = 1.1; ctx.beginPath();
      let started = false;
      for (let i = 0; i < Math.min(vals.length, lim); i++) {
        if (vals[i] == null) continue;
        const xx = px(i), yy = py(vals[i]);
        if (!started) { ctx.moveTo(xx, yy); started = true; } else ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    };
    line(dif, P.ma5 || 'rgba(247,201,72,.95)');
    line(dea, LT ? '#8C6B5E' : 'rgba(220,230,245,.85)');
    this.text('MACD', x + 2, y + 1, 9, P.ma5 || 'rgba(247,201,72,.85)');
    const lastDif = dif[dif.length - 1], lastDea = dea[dea.length - 1];
    if (lastDif != null) this.text('DIF ' + lastDif.toFixed(2) + '  DEA ' + (lastDea || 0).toFixed(2), x + w, y + 1, 8, P.dim || 'rgba(180,195,220,.75)', 'right');
  }

  drawKdjPane(x, y, w, h, all, px) {
    const P = this._chartPal || {};
    const LT = this.ui().light;
    const { k, d, j } = all.kdj;
    const lim = (this.geo && this.geo.n) || k.length;
    const py = v => y + h - Math.max(0, Math.min(100, v)) / 100 * h;
    ctx.strokeStyle = P.grid || 'rgba(255,255,255,.12)';
    ctx.setLineDash && ctx.setLineDash([3, 3]);
    [20, 80].forEach(v => {
      ctx.beginPath(); ctx.moveTo(x, py(v)); ctx.lineTo(x + w, py(v)); ctx.stroke();
    });
    ctx.setLineDash && ctx.setLineDash([]);
    const line = (vals, color) => {
      ctx.strokeStyle = color; ctx.lineWidth = 1.1; ctx.beginPath();
      let started = false;
      for (let i = 0; i < Math.min(vals.length, lim); i++) {
        if (vals[i] == null) continue;
        const xx = px(i), yy = py(vals[i]);
        if (!started) { ctx.moveTo(xx, yy); started = true; } else ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    };
    line(k, P.ma5 || 'rgba(247,201,72,.95)');
    line(d, P.ma10 || 'rgba(110,168,255,.9)');
    line(j, LT ? '#B07264' : 'rgba(200,130,255,.85)');
    this.text('KDJ', x + 2, y + 1, 9, P.ma5 || 'rgba(247,201,72,.85)');
    const last = k[k.length - 1];
    if (last != null) this.text('K ' + last.toFixed(1) + '  D ' + (d[d.length - 1] || 0).toFixed(1) + '  J ' + (j[j.length - 1] || 0).toFixed(1), x + w, y + 1, 8, P.dim || 'rgba(180,195,220,.75)', 'right');
  }

  drawRsiPane(x, y, w, h, all, px) {
    const P = this._chartPal || {};
    const vals = all.rsi14;
    const py = v => y + h - Math.max(0, Math.min(100, v)) / 100 * h;
    ctx.strokeStyle = P.grid || 'rgba(255,255,255,.12)';
    ctx.setLineDash && ctx.setLineDash([3, 3]);
    [30, 70].forEach(v => {
      ctx.beginPath(); ctx.moveTo(x, py(v)); ctx.lineTo(x + w, py(v)); ctx.stroke();
    });
    ctx.setLineDash && ctx.setLineDash([]);
    ctx.strokeStyle = this.ui().light ? '#E5853C' : 'rgba(255,160,80,.95)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    let started = false;
    const limR = (this.geo && this.geo.n) || vals.length;
    for (let i = 0; i < Math.min(vals.length, limR); i++) {
      if (vals[i] == null) continue;
      const xx = px(i), yy = py(vals[i]);
      if (!started) { ctx.moveTo(xx, yy); started = true; } else ctx.lineTo(xx, yy);
    }
    ctx.stroke();
    this.text('RSI', x + 2, y + 1, 9, this.ui().light ? '#D97A2E' : 'rgba(255,160,80,.9)');
    const last = vals[vals.length - 1];
    if (last != null) this.text('RSI14 ' + last.toFixed(1), x + w, y + 1, 8, P.dim || 'rgba(180,195,220,.75)', 'right');
  }

  // 指标 Tab 文字按真实字宽收窄：先缩字号，仍超宽就截断加省略号
  fitTabLabel(label, maxW, size) {
    const s = String(label == null ? '' : label);
    const font = px => 'bold ' + px + 'px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif';
    ctx.font = font(size);
    if (ctx.measureText(s).width <= maxW) return s;
    let px = size - 0.5;
    while (px >= 7.5) {
      ctx.font = font(px);
      if (ctx.measureText(s).width <= maxW) return s;
      px -= 0.5;
    }
    ctx.font = font(8);
    let out = s;
    while (out.length > 1 && ctx.measureText(out + '…').width > maxW) out = out.slice(0, -1);
    return out + '…';
  }

  drawIndicatorBar(y) {
    const W = this.W;
    const U = this.ui();
    const st = this.state;
    if (!st) return;
    const names = st.optional || [];
    if (!names.length) return;
    const metaOf = id => (st.indMeta || []).find(m => m.id === id) || null;
    const gap = 5;
    const cw = (W - 28 - gap * (names.length - 1)) / Math.max(1, names.length);
    let x = 14;
    const h = 21;
    // 未解锁的指标用暖金色，别用灰白——这一条是道具入口，得看起来「值得点」
    const lockedFill = U.light ? 'rgba(255,203,96,.97)' : 'rgba(255,186,72,.30)';
    const lockedInk = U.light ? '#5B3B05' : '#FFD489';
    const lockedEdge = U.light ? 'rgba(226,146,18,.95)' : 'rgba(255,198,92,.72)';
    names.forEach(name => {
      const active = st.activeIndicator === name;
      const unlocked = st.unlocked.includes(name);
      const meta = metaOf(name);
      const label = meta ? (meta.short || meta.name || name) : name;
      this.fillRound(x, y, cw, h, 9, active ? U.accent
        : (unlocked ? (U.light ? 'rgba(255,255,255,.99)' : 'rgba(255,255,255,.16)') : lockedFill));
      this.strokeRound(x, y, cw, h, 9, active ? 'rgba(255,255,255,.95)'
        : (unlocked ? (U.light ? 'rgba(232,64,44,.30)' : 'rgba(255,255,255,.30)') : lockedEdge), 1.4);
      const fitLabel = this.fitTabLabel(label, cw - 8, 10);
      this.text(fitLabel, x + cw / 2, y + 5, 10, active ? U.onAccent : (unlocked ? (U.light ? U.text : C.text) : lockedInk), 'center', 'bold');
      this.hit['ind:' + name] = { x, y, w: cw, h };
      x += cw + gap;
    });
  }

  drawStats(y) {
    const W = this.W;
    const U = this.ui();
    const gap = 7;
    const sw = (W - 28 - gap * 2) / 3;
    const p = (this.state && this.state.portfolio) || { equity: 10000, returnPct: 0, shares: 0 };
    const holdNow = (this.state && this.state.finished && this.finalPending) ? !!this.finalHolding : p.shares > 0;
    const items = [
      { k: '总资产', v: fmt(p.equity), c: U.text },
      { k: '本关收益', v: (p.returnPct >= 0 ? '+' : '') + fmt(p.returnPct) + '%', c: p.returnPct >= 0 ? U.red : U.green },
      { k: '持仓', v: holdNow ? '持股' : '空仓', c: holdNow ? U.accent : U.muted }
    ];
    items.forEach((it, i) => {
      const x = 14 + i * (sw + gap);
      if (U.light) {
        this.fillRound(x, y + 2, sw, 40, 12, 'rgba(217,95,61,.10)');
        this.fillRound(x, y, sw, 40, 12, U.panel);
        this.strokeRound(x, y, sw, 40, 12, 'rgba(232,64,44,.24)', 1.2);
      } else {
        this.fillRound(x, y, sw, 40, 12, 'rgba(255,255,255,.12)');
        this.strokeRound(x, y, sw, 40, 12, 'rgba(255,255,255,.24)', 1.4);
      }
      this.text(it.k, x + 9, y + 6, 9, U.muted);
      this.text(it.v, x + 9, y + 19, 14, it.c, 'left', 'bold');
    });
  }

  drawIdleTip() {
    const r = this.chartRect;
    if (!r) return;
    const U = this.ui();
    const LT = U.light;
    const w = Math.min(this.W - 44, 252);
    const h = 38;
    const x = (this.W - w) / 2;
    const y = r.y + 26;
    const fill = LT ? 'rgba(255,236,190,.98)' : 'rgba(255,216,77,.96)';
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(x + w - 40, y + 1);
    ctx.lineTo(x + w - 30, y - 9);
    ctx.lineTo(x + w - 22, y + 1);
    ctx.closePath();
    ctx.fill();
    this.fillRound(x, y, w, h, 14, fill);
    this.strokeRound(x, y, w, h, 14, LT ? 'rgba(255,196,120,.9)' : C.white, 2);
    this.text('👆', x + 9, y + 9, 15, C.ink);
    this.text('不好判断涨跌？', x + 32, y + 6, 11, LT ? '#6B4423' : C.ink, 'left', 'bold');
    this.text('点上面的指标来辅助判断', x + 32, y + 21, 9, LT ? 'rgba(120,78,45,.85)' : 'rgba(32,18,63,.72)');
  }

  drawDialog() {
    const W = this.W, H = this.H, d = this.dialog;
    const U = this.ui();
    const LT = U.light;
    ctx.fillStyle = LT ? 'rgba(60,30,22,.40)' : 'rgba(3,7,12,.80)';
    ctx.fillRect(0, 0, W, H);
    // 统一留白：内边距 24，标题下 16，正文行高 19，正文到按钮 20，按钮到底 24
    const pad = 24;
    const cw = Math.min(W - 24, 330);
    const lines = this.richWrap(d.text || '', cw - pad * 2, 12).slice(0, 6);
    const opts = d.kind === 'pick' ? (d.options || []) : [];
    const optH = 40;
    const titleH = 24, btnH = 40, lineH = 19, gapTitle = 16, gapBtn = 20;
    const optBlock = opts.length ? opts.length * optH + 16 : 0;
    const ch = pad + titleH + gapTitle + lines.length * lineH + optBlock + gapBtn + btnH + pad;
    const x = (W - cw) / 2, y = Math.max(40, (H - ch) / 2);
    const textTop = y + pad + titleH + gapTitle;
    if (LT) {
      this.fillRound(x, y + 6, cw, ch, 22, 'rgba(217,95,61,.15)');
      this.fillRound(x, y, cw, ch, 22, 'rgba(255,255,255,.99)');
      this.strokeRound(x, y, cw, ch, 22, 'rgba(232,64,44,.28)', 2);
      this.gameText(d.title || '', W / 2, y + pad + 8, 17, {
        fillTop: '#FF7A66', fillBottom: U.deep, stroke: 4.4, strokeColor: 'rgba(255,255,255,.98)',
        shadowColor: 'rgba(217,95,61,.26)', shadowBlur: 3, shadowY: 2
      });
      lines.forEach((l, i) => this.richLine(l, x + pad, textTop + i * lineH, 12, U.text, U.accent));
    } else {
      this.cartoonPanel(x, y, cw, ch, 22, 'rgba(16,27,46,.98)', 'rgba(255,255,255,.46)');
      this.gameText(d.title || '', W / 2, y + pad + 8, 16, { fillTop: '#ffffff', fillBottom: '#ffe9a8', stroke: 3.4, strokeColor: 'rgba(8,20,36,.9)' });
      lines.forEach((l, i) => this.richLine(l, x + pad, textTop + i * lineH, 12, '#e8dffb', '#ffd85a'));
    }
    const optTop = textTop + lines.length * lineH + 16;
    opts.forEach((name, i) => {
      const oy = optTop + i * optH;
      this.fillRound(x + pad, oy, cw - pad * 2, 32, 10, LT ? 'rgba(255,255,255,.96)' : 'rgba(255,255,255,.14)');
      this.strokeRound(x + pad, oy, cw - pad * 2, 32, 10, LT ? 'rgba(232,64,44,.30)' : 'rgba(255,216,77,.5)', 1.4);
      this.text(name, x + pad + 12, oy + 8, 13, LT ? U.deep : C.gold, 'left', 'bold');
      const unlocked = this.state && this.state.unlocked && this.state.unlocked.includes(name);
      this.text(unlocked ? '已解锁' : '点击解锁', x + cw - pad - 12, oy + 10, 10, LT ? U.muted : 'rgba(255,255,255,.6)', 'right');
      this.hit['pick:' + name] = { x: x + pad, y: oy, w: cw - pad * 2, h: 32 };
    });
    const by = y + ch - pad - btnH;
    const two = d.kind !== 'pick' && d.kind !== 'info' && d.cancel !== false;
    const bw = two ? (cw - pad * 2 - 10) / 2 : cw - pad * 2;
    if (two) {
      this.chunkyBtn(x + pad, by, bw, btnH, '取消', LT ? {
        top: 'rgba(255,255,255,.99)', bottom: 'rgba(255,238,232,.99)', edge: 0, radius: 14, size: 13,
        color: U.muted, strokeColor: 'rgba(255,180,155,.6)', lw: 1.4, soft: true, textStroke: 0, gloss: false
      } : {
        top: 'rgba(70,100,138,.98)', bottom: 'rgba(36,58,86,.98)', edge: 5, radius: 14, size: 13,
        color: C.white, strokeColor: 'rgba\(255,255,255,\.34\)', lw: 1.4
      });
      this.hit.dlgCancel = { x: x + pad, y: by, w: bw, h: btnH };
    }
    const okX = two ? x + pad + bw + 10 : x + pad;
    const okLabel = String(d.ok || '确定');
    const okSize = (okLabel.length > 9 ? 10 : (okLabel.length > 7 ? 11 : 13));
    this.chunkyBtn(okX, by, bw, btnH, okLabel, LT ? {
      top: U.accent, bottom: U.deep, edge: 0, radius: 14, size: okSize,
      color: U.onAccent, strokeColor: 'rgba(255,255,255,.9)', lw: 1.6, soft: true, textStroke: 0
    } : {
      top: '#ffe488', bottom: '#efa11f', edge: 5, radius: 14, size: okSize, color: '#2a1a02'
    });
    this.hit.dlgOk = { x: okX, y: by, w: bw, h: btnH };
  }

  drawItemDock(y) {
    const W = this.W;
    const U = this.ui();
    const st = this.state;
    if (!st) return;
    const items = [
      { key: 'hint', icon: '💡', label: '提示', color: U.light ? 'rgba(255,196,74,.95)' : 'rgba(255,216,77,.88)' },
      { key: 'undo', icon: '↺', label: '反悔', color: U.light ? 'rgba(120,205,255,.92)' : 'rgba(122,215,255,.82)' },
      { key: 'replay', icon: '⟳', label: '重演', color: U.light ? 'rgba(244,114,94,.95)' : 'rgba(255,138,199,.86)' }
    ];
    const slot = (W - 28) / 3;
    const d = 54;
    // 图标 + 文字当成一个整体，在圆里做真正的垂直居中
    const iconSize = 18, labelSize = 8, gapY = 7;
    const blockH = iconSize + gapY + labelSize;
    const topY = y + (d - blockH) / 2;
    items.forEach((it, i) => {
      const x = 14 + i * slot + (slot - d) / 2;
      const n = st.items ? (st.items[it.key] || 0) : 0;
      this.iconBubble(x, y, d, it.icon, {
        fill: n > 0 ? it.color : (U.light ? 'rgba(255,255,255,.7)' : 'rgba(255,255,255,.10)'),
        stroke: n > 0 ? 'rgba(255,255,255,.95)' : (U.light ? 'rgba(232,64,44,.22)' : 'rgba(255,255,255,.22)'),
        iconSize,
        dy: (topY + iconSize / 2) - (y + d / 2),
        color: U.light ? U.text : C.text
      });
      this.textM(it.label, x + d / 2, topY + iconSize + gapY + labelSize / 2, labelSize, n > 0 ? U.text : U.muted, 'center', 'bold');
      this.pill(x + d - 19, y - 4, 20, 17, String(n), {
        fill: n > 0 ? U.accent : (U.light ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.18)'),
        color: n > 0 ? U.onAccent : U.muted,
        size: 9,
        stroke: U.light ? 'rgba(255,255,255,.95)' : C.white,
        lw: 1
      });
      if (!this.busy && !this.result) this.hit['item:' + it.key] = { x, y, w: d, h: d };
    });
  }

  button(x, y, w, h, label, bg, disabled, id) {
    const edge = 5;
    const g = ctx.createLinearGradient(x, y, x, y + h - edge);
    g.addColorStop(0, bg);
    g.addColorStop(1, 'rgba(0,0,0,.42)');
    this.fillRound(x, y + edge, w, h - edge, 13, 'rgba(3,8,16,.5)');
    this.fillRound(x, y, w, h - edge, 13, g);
    this.strokeRound(x, y, w, h - edge, 13, disabled ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.7)', 1.6);
    if (!disabled) this.hit[id] = { x, y, w, h };
    const size = 15;
    this.textM(this.fitLabel(label, w, size), x + w / 2, y + (h - edge) / 2, size, disabled ? 'rgba(255,255,255,.42)' : C.white, 'center', 'bold');
  }

  drawControls(y) {
    const W = this.W;
    const gap = 8;
    const bw = (W - 28 - gap * 2) / 3;
    const p = this.state ? this.state.portfolio : { shares: 0 };
    const holding = p.shares > 0;
    this.button(14, y, bw, 43, '买入', '#e33b52', this.busy || holding || !!this.result, 'buy');
    this.button(14 + bw + gap, y, bw, 43, '卖出', '#1cc39a', this.busy || !holding || !!this.result, 'sell');
    this.button(14 + (bw + gap) * 2, y, bw, 43, '跳过', '#29344e', this.busy || !!this.result, 'skip');
  }

  drawLogLine(y) {
    const W = this.W;
    const line = this.wrap(this.log || '', W - 76, 9)[0] || '';
    if (!line) return;
    this.fillRound(14, y, W - 28, 26, 12, 'rgba(255,255,255,.10)');
    this.strokeRound(14, y, W - 28, 26, 12, 'rgba(255,255,255,.18)', 1);
    this.text('🐮', 21, y + 6, 11, C.white);
    this.text(line, 42, y + 7, 9, '#efe8ff');
  }

  drawLog(y) {
    const W = this.W;
    this.fillRound(14, y, W - 28, 42, 16, 'rgba(255,255,255,.12)');
    this.strokeRound(14, y, W - 28, 42, 16, 'rgba(255,255,255,.14)', 1.5);
    this.fillRound(24, y + 9, 26, 26, 13, 'rgba(255,216,77,.22)');
    this.text('🐮', 28, y + 12, 15, C.white);
    const lines = this.wrap(this.log, W - 84, 10).slice(0, 2);
    lines.forEach((l, i) => this.text(l, 58, y + 7 + i * 15, 10, '#f2e9ff'));
  }

  drawLoading() {
    const W = this.W, H = this.H;
    const U = this.ui();
    const LT = U.light;
    ctx.fillStyle = LT ? 'rgba(255,255,255,.92)' : 'rgba(8,12,24,.78)';
    ctx.fillRect(0, 0, W, H);
    this.text(this.loadingText, W / 2, H / 2 - 18, 13, LT ? U.deep : C.text, 'center', 'bold');
    this.fillRound(W / 2 - 30, H / 2 + 8, 60, 5, 3, LT ? 'rgba(232,64,44,.25)' : 'rgba(255,255,255,.16)');
    this.fillRound(W / 2 - 22, H / 2 + 8, 24, 5, 3, LT ? U.accent : C.gold);
  }

  drawSidebar() {
    const W = this.W, H = this.H;
    const sb = this.sidebar;
    const U = this.ui();
    const LT = U.light;
    ctx.fillStyle = LT ? 'rgba(60,30,22,.42)' : 'rgba(5,8,16,.84)';
    ctx.fillRect(0, 0, W, H);
    const cw = Math.min(W - 36, 340);
    const ch = 358;
    const x = (W - cw) / 2, y = Math.max(28, (H - ch) / 2);
    if (LT) {
      this.fillRound(x, y + 6, cw, ch, 20, 'rgba(217,95,61,.14)');
      this.fillRound(x, y, cw, ch, 20, 'rgba(255,255,255,.99)');
      this.strokeRound(x, y, cw, ch, 20, 'rgba(232,64,44,.28)', 2);
    } else {
      const g = ctx.createLinearGradient(0, y, 0, y + ch);
      g.addColorStop(0, '#18243d'); g.addColorStop(1, '#0c1324');
      ctx.fillStyle = g;
      this.roundRect(x, y, cw, ch, 18); ctx.fill();
      this.strokeRound(x, y, cw, ch, 18, '#35486f', 1);
    }

    this.text('首页侧边栏入口奖励', W / 2, y + 22, LT ? 18 : 19, LT ? U.deep : C.text, 'center', 'bold');
    this.text('每天从抖音首页侧边栏进入，领 1 个提示道具', W / 2, y + 50, 11, U.muted, 'center');

    const steps = [
      ['1', '点下方按钮，去抖音首页侧边栏'],
      ['2', '在侧边栏点「牛熊闯关」图标'],
      ['3', '回到游戏，领取今日奖励']
    ];
    steps.forEach((s, i) => {
      const sy = y + 82 + i * 38;
      this.fillRound(x + 22, sy, 22, 22, 11, LT ? 'rgba(232,64,44,.25)' : '#1d2c4a');
      this.text(s[0], x + 33, sy + 4, 11, LT ? U.deep : '#9fb3ff', 'center', 'bold');
      this.text(s[1], x + 52, sy + 5, 12, LT ? U.text : '#c9d6ec');
    });

    this.fillRound(x + 22, y + 208, cw - 44, 38, 10, LT ? 'rgba(255,255,255,.96)' : '#101a2d');
    this.strokeRound(x + 22, y + 208, cw - 44, 38, 10, LT ? 'rgba(255,180,155,.55)' : '#263451');
    this.text('今日奖励', x + 36, y + 218, 10, U.muted);
    this.text('提示道具 ×1', x + cw - 36, y + 216, 15, LT ? U.deep : C.gold, 'right', 'bold');

    const by = y + 260;
    let label = '去首页侧边栏';
    let colorTop = LT ? U.accent : C.gold;
    let colorBot = LT ? U.deep : C.gold;
    let textColor = LT ? U.onAccent : '#1a1400';
    if (sb.claimed) {
      label = '今天已领取';
      colorTop = LT ? 'rgba(255,255,255,.96)' : '#263451';
      colorBot = colorTop;
      textColor = LT ? 'rgba(150,110,95,.75)' : '#8a9ab8';
    } else if (sb.fromSidebar) {
      label = sb.busy ? '领取中…' : '立即领奖';
    }
    const grd = ctx.createLinearGradient(0, by, 0, by + 44);
    grd.addColorStop(0, colorTop); grd.addColorStop(1, colorBot);
    this.fillRound(x + 22, by + (LT ? 3 : 0), cw - 44, 44, 14, LT ? 'rgba(120,30,20,.18)' : colorTop);
    this.fillRound(x + 22, by, cw - 44, 44, 14, grd);
    this.strokeRound(x + 22, by, cw - 44, 44, 14, sb.claimed ? 'rgba(255,180,155,.5)' : 'rgba(255,255,255,.9)', 1.6);
    this.text(label, W / 2, by + 11, 15, textColor, 'center', 'bold');
    this.hit.sidebarAction = { x: x + 22, y: by, w: cw - 44, h: 44 };

    if (sb.msg) {
      this.text(sb.msg, W / 2, y + 312, 11, sb.msg.indexOf('失败') >= 0 ? '#E0574F' : (LT ? U.muted : '#9fb3ff'), 'center');
    }

    this.fillRound(x + cw - 38, y + 14, 26, 26, 9, LT ? 'rgba(255,255,255,.95)' : '#1b2438');
    this.strokeRound(x + cw - 38, y + 14, 26, 26, 9, LT ? 'rgba(255,180,155,.5)' : '#1b2438', 1);
    this.text('×', x + cw - 26, y + 17, 18, LT ? U.muted : '#8a9ab8', 'center');
    this.hit.sidebarClose = { x: x + cw - 38, y: y + 14, w: 26, h: 26 };
  }

  drawResult() {
    const W = this.W, H = this.H;
    const U = this.ui();
    const r = this.result;
    ctx.fillStyle = U.light ? 'rgba(60,30,22,.54)' : 'rgba(3,7,12,.82)';
    ctx.fillRect(0, 0, W, H);
    if (r.returnPct > 0) {
      const cols = ['#FFD54A', '#FF7FB8', '#7AD7FF', '#37DDA2', '#FF6A85'];
      for (let i = 0; i < 18; i++) {
        const cx2 = (i * 97 + 30) % W;
        const band = i % 2 === 0 ? 0 : 1;
        const cy2 = band === 0 ? (12 + (i * 17) % 110) : (H - 132 + (i * 23) % 110);
        ctx.save();
        ctx.translate(cx2, cy2);
        ctx.rotate((i % 7) * 0.4);
        ctx.fillStyle = cols[i % cols.length];
        ctx.globalAlpha = U.light ? 0.55 : 0.7;
        ctx.fillRect(-3, -2, 6, 4);
        ctx.restore();
      }
    }
    const cw = Math.min(W - 32, 344);
    const storyText = String(r.kStory || '').trim();
    const hasKStory = Boolean(storyText);
    const expanded = Boolean(this.kStoryExpand);
    // 有故事解读时卡片加高并把内容直接排在结算页里；展开态按文字长度收放，最长铺到整屏
    const storyLines = hasKStory ? this.wrap(storyText, cw - 40, 10) : [];
    const expandedNeed = 464 + storyLines.length * 13;
    const collapsedNeed = 484 + Math.min(storyLines.length, 5) * 14;
    const ch = hasKStory
      ? (expanded ? Math.min(Math.max(530, expandedNeed), Math.min(H - 24, 820)) : Math.min(collapsedNeed, 566))
      : 404;
    const x = (W - cw) / 2, y = Math.max(18, (H - ch) / 2);
    if (U.light) {
      this.fillRound(x, y + 6, cw, ch, 24, 'rgba(217,95,61,.14)');
      this.fillRound(x, y, cw, ch, 24, 'rgba(255,255,255,.99)');
      this.strokeRound(x, y, cw, ch, 24, 'rgba(232,64,44,.28)', 2);
    } else {
      this.cartoonPanel(x, y, cw, ch, 22, 'rgba(16,27,46,.97)', 'rgba(255,255,255,.48)');
    }

    const up = r.returnPct >= 0;
    const titleTxt = r.earlyExit ? '中途退出 · 已结算' : (up ? (U.light ? '闯关完成' : '🎉 闯关完成') : '这关亏了');
    if (U.light) {
      this.gameText(titleTxt, W / 2, y + 30, 24, {
        fillTop: '#FF7A66', fillBottom: U.deep, stroke: 5, strokeColor: 'rgba(255,255,255,.98)',
        shadowColor: 'rgba(217,95,61,.30)', shadowBlur: 4, shadowY: 2, weight: 900
      });
    } else {
      this.text(titleTxt, W / 2, y + 14, 20, C.text, 'center', 'bold');
    }
    this.text('第 ' + (this.levelIndex + 1) + ' 关 · ' + this.ellipsis(r.levelName || '', cw - 40, 12), W / 2, y + 46, 12, U.muted, 'center');

    this.drawResultStars(W / 2, y + 78);

    // 两行结构：第一行「本关收益率」左、理论最大右，大数字居中；第二行三格资产，数字自动换算万/亿
    this.text('本关收益率', x + 22, y + 120, 10, U.muted, 'left');
    this.text(r.maxReturnPct > 0 ? '理论最大 +' + fmt(r.maxReturnPct) + '%' : '这一段无可盈利买点', x + cw - 22, y + 120, 10, U.muted, 'right');
    this.text((up ? '+' : '') + fmt(r.returnPct) + '%', W / 2, y + 133, 25, up ? U.red : U.green, 'center', 'bold');

    const gap = 8;
    const sw = (cw - 36 - gap * 2) / 3;
    const chips = [
      { k: '本关盈亏', v: (r.pnl >= 0 ? '+' : '') + fmtMoney(r.pnl), c: r.pnl >= 0 ? U.red : U.green },
      { k: '总资产', v: fmtMoney(r.equity), c: U.deep },
      { k: '累计收益', v: (r.totalPct >= 0 ? '+' : '') + fmt(r.totalPct) + '%', c: r.totalPct >= 0 ? U.red : U.green }
    ];
    chips.forEach((it, i) => {
      const bx = x + 18 + i * (sw + gap);
      if (U.light) {
        this.fillRound(bx, y + 170, sw, 52, 12, 'rgba(255,255,255,.96)');
        this.strokeRound(bx, y + 170, sw, 52, 12, 'rgba(255,190,165,.55)', 1.2);
      } else {
        this.fillRound(bx, y + 170, sw, 52, 12, 'rgba(255,255,255,.09)');
        this.strokeRound(bx, y + 170, sw, 52, 12, 'rgba(255,255,255,.20)', 1.2);
      }
      this.text(it.k, bx + sw / 2, y + 178, 10, U.muted, 'center');
      const vs = String(it.v).replace(/[+\-]/g, '').length > 7 ? 12 : 15;
      this.text(it.v, bx + sw / 2, y + (vs === 12 ? 195 : 194), vs, it.c, 'center', 'bold');
    });

    const note = r.earlyExit
      ? '中途退出，按当前价结算，剩余跳数不计入。'
      : (r.forcedClose ? '结束时仍持股，按最后一根收盘价结算。' : '已按你最后一次卖出结算。');
    this.text(note + '收益会累加进总资产。', W / 2, y + 228, 10, U.muted, 'center');

    // 游戏化立体按钮：厚底边 + 渐变面 + 顶部高光，图标+文字整体居中；统一从卡片底部往上钉住
    const halfW = (cw - 44) / 2;
    const by1 = y + ch - 156;

    this.chunkyBtn(x + 16, by1, halfW, 48, '再玩本关', U.light ? {
      icon: 'replay', top: 'rgba(255,255,255,.99)', bottom: 'rgba(255,236,228,.99)', edge: 0, radius: 16, size: 16,
      color: U.deep, strokeColor: 'rgba(255,150,120,.75)', lw: 1.8, gloss: true, soft: true, textStroke: 0
    } : {
      icon: 'replay', top: '#4a7fb5', bottom: '#2d5480', edge: 6, radius: 16, size: 16, color: C.white, strokeColor: 'rgba(255,255,255,.55)'
    });
    this.hit.again = { x: x + 16, y: by1, w: halfW, h: 48 };

    const nx = x + 28 + halfW;
    const isLast = this.levelIndex + 1 >= this.levels.length;
    this.chunkyBtn(nx, by1, halfW, 48, isLast ? '全部通关' : '下一关', U.light ? {
      icon: isLast ? 'check' : 'next', top: U.accent, bottom: U.deep, edge: 0, radius: 16, size: 16,
      color: U.onAccent, strokeColor: 'rgba(255,255,255,.85)', lw: 1.8, gloss: true, soft: true, textStroke: 0
    } : {
      icon: isLast ? 'check' : 'next', top: '#ffe488', bottom: '#efa11f', edge: 6, radius: 16, size: 16, color: '#2a1a02'
    });
    this.hit.next = { x: nx, y: by1, w: halfW, h: 48 };

    const by2 = y + ch - 100;
    const sx1 = x + 16, sx2 = x + 28 + halfW;
    this.chunkyBtn(sx1, by2, halfW, 42, '分享战绩图', U.light ? {
      icon: 'image', top: '#FFFFFF', bottom: '#FFE7E1', edge: 0, radius: 15, size: 15, color: '#B6251A',
      strokeColor: 'rgba(232,64,44,.42)', lw: 1.6, gloss: true, soft: true, textStroke: 0
    } : {
      icon: 'image', top: '#FF8A76', bottom: '#D93A25', edge: 5, radius: 15, size: 15, color: '#ffffff', strokeColor: 'rgba(255,255,255,.72)'
    });
    this.hit.sharePic = { x: sx1, y: by2, w: halfW, h: 42 };

    this.chunkyBtn(sx2, by2, halfW, 42, this.videoPath ? '分享录屏' : (this.recording ? '录制中…' : '分享录屏'), U.light ? {
      icon: 'video', top: '#FFFFFF', bottom: '#E4F1FA', edge: 0, radius: 15, size: 15, color: '#1D6E96',
      strokeColor: 'rgba(120,190,235,.65)', lw: 1.6, gloss: true, soft: true, textStroke: 0
    } : {
      icon: 'video', top: '#9fe4ff', bottom: '#3fa3da', edge: 5, radius: 15, size: 15, color: '#062a3a', strokeColor: 'rgba(255,255,255,.72)'
    });
    this.hit.shareVideo = { x: sx2, y: by2, w: halfW, h: 42 };

    const backY = y + ch - 44;
    this.chunkyBtn(x + cw / 2 - 54, backY, 108, 32, '返回选关', U.light ? {
      icon: 'back', iconScale: 1.02, top: 'rgba(255,255,255,.92)', bottom: 'rgba(255,244,241,.9)', edge: 0, radius: 14, size: 13,
      color: U.muted, strokeColor: 'rgba(232,64,44,.32)', lw: 1.2, soft: true, textStroke: 0, gloss: false
    } : {
      icon: 'back', iconScale: 1.02, top: 'rgba(60,88,124,.95)', bottom: 'rgba(30,50,76,.95)', edge: 4, radius: 14, size: 13,
      color: 'rgba(255,255,255,.85)', strokeColor: 'rgba(255,255,255,.14)', lw: 1.2
    });
    this.hit.toSelect = { x: x + cw / 2 - 54, y: backY, w: 108, h: 32 };

    // K 线故事解读：直接排在结算卡里（不弹窗），默认 3 行摘要，可原地展开全文
    if (hasKStory) {
      const stLabelY = y + 258;
      this.text('K 线故事解读', x + 20, stLabelY, 11, U.light ? U.deep : C.text, 'left', 'bold');
      // 标题上方一条细线，和结算数字分开
      ctx.save();
      ctx.strokeStyle = U.light ? 'rgba(232,64,44,.22)' : 'rgba(255,255,255,.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 20, stLabelY - 10);
      ctx.lineTo(x + cw - 20, stLabelY - 10);
      ctx.stroke();
      ctx.restore();

      const lineTop = stLabelY + 22;
      const lineBottom = y + ch - 168;
      const lineH = expanded ? 13 : 14;
      const lines = storyLines;
      const cap = Math.max(1, Math.floor((lineBottom - lineTop) / lineH));
      const showN = expanded ? Math.min(lines.length, cap) : Math.min(lines.length, 5);
      const truncated = showN < lines.length;
      for (let i = 0; i < showN; i++) {
        let ln = lines[i];
        if (i === showN - 1 && truncated) ln = ln.slice(0, Math.max(1, ln.length - 1)) + '…';
        this.text(ln, x + 20, lineTop + i * lineH, 10, U.light ? U.text : 'rgba(232,240,252,.92)');
      }

      if (truncated || expanded) {
        const pillW = 84, pillH = 20;
        const px = x + (cw - pillW) / 2;
        const py = lineTop + showN * lineH + 4;
        if (U.light) {
          this.fillRound(px, py, pillW, pillH, 10, 'rgba(232,64,44,.10)');
          this.strokeRound(px, py, pillW, pillH, 10, 'rgba(232,64,44,.30)', 1.1);
        } else {
          this.fillRound(px, py, pillW, pillH, 10, 'rgba(255,255,255,.10)');
          this.strokeRound(px, py, pillW, pillH, 10, 'rgba(255,255,255,.24)', 1.1);
        }
        const plabel = expanded ? '收起' : '展开全文';
        this.text(plabel, x + cw / 2, py + 4, 10, U.light ? U.deep : 'rgba(255,255,255,.92)', 'center', 'bold');
        this.hit.kStory = { x: px, y: py, w: pillW, h: pillH };
      }
    }

    if (this.shareMsg) {
      this.text(this.shareMsg, W / 2, y + ch - 12, 8, this.shareMsg.indexOf('失败') >= 0 ? '#ffb3c0' : C.mint, 'center');
    }
  }

  // ---------- 结算页星星 ----------
  starPath(cx, cy, rO, rI) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI / 2 + i * Math.PI / 5;
      const r = i % 2 === 0 ? rO : rI;
      const px = cx + Math.cos(ang) * r;
      const py = cy + Math.sin(ang) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  // 立体金星：底部投影 + 斜向金色渐变 + 玻璃高光 + 下半压暗，做出厚度；空星是内凹浅槽
  drawStar(cx, cy, r, filled, light) {
    if (r <= 0.4) return;
    const ri = r * 0.46;
    if (filled) {
      ctx.save();
      ctx.shadowColor = 'rgba(140,72,0,.36)';
      ctx.shadowBlur = r * 0.55;
      ctx.shadowOffsetY = r * 0.22;
      this.starPath(cx, cy, r, ri);
      ctx.fillStyle = '#FFC02E';
      ctx.fill();
      ctx.restore();

      const g = ctx.createLinearGradient(cx - r * 0.5, cy - r, cx + r * 0.35, cy + r);
      g.addColorStop(0, '#FFFCE8');
      g.addColorStop(0.30, '#FFE071');
      g.addColorStop(0.62, '#FFC020');
      g.addColorStop(1, '#D97B00');
      this.starPath(cx, cy, r, ri);
      ctx.fillStyle = g;
      ctx.fill();

      ctx.save();
      this.starPath(cx, cy, r, ri);
      ctx.clip();
      const gh = ctx.createLinearGradient(cx, cy - r, cx, cy + r * 0.1);
      gh.addColorStop(0, 'rgba(255,255,255,.88)');
      gh.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gh;
      ctx.beginPath();
      ctx.ellipse(cx - r * 0.1, cy - r * 0.42, r * 0.6, r * 0.33, -0.25, 0, Math.PI * 2);
      ctx.fill();
      const gd = ctx.createLinearGradient(cx, cy, cx, cy + r);
      gd.addColorStop(0, 'rgba(120,60,0,0)');
      gd.addColorStop(1, 'rgba(150,72,0,.34)');
      ctx.fillStyle = gd;
      ctx.fillRect(cx - r, cy, r * 2, r);
      ctx.restore();

      this.starPath(cx, cy, r, ri);
      ctx.lineWidth = Math.max(1, r * 0.10);
      ctx.strokeStyle = 'rgba(150,80,4,.92)';
      ctx.stroke();
    } else {
      this.starPath(cx, cy, r, ri);
      ctx.fillStyle = light ? '#EFDCD3' : 'rgba(255,255,255,.10)';
      ctx.fill();
      ctx.lineWidth = Math.max(1, r * 0.1);
      ctx.strokeStyle = light ? 'rgba(198,136,108,.66)' : 'rgba(255,255,255,.28)';
      ctx.stroke();
      ctx.save();
      ctx.translate(0, r * 0.10);
      this.starPath(cx, cy, r * 0.84, ri * 0.84);
      ctx.lineWidth = 1;
      ctx.strokeStyle = light ? 'rgba(198,136,108,.40)' : 'rgba(255,255,255,.16)';
      ctx.stroke();
      ctx.restore();
    }
  }

  drawResultStars(cx, cy) {
    const r = this.result || {};
    const stars = Math.max(0, Math.min(5, Number(r.stars) || 0));
    const U = this.ui();
    const size = 25, gap = 6;
    const totalW = size * 5 + gap * 4;
    const sx = cx - totalW / 2;
    const t = this.starAnimOn ? (Date.now() - this.starAnimStart) / 1000 : 9;
    for (let k = 0; k < 5; k++) {
      const scx = sx + k * (size + gap) + size / 2;
      this.drawStar(scx, cy, size / 2, false, U.light);
      if (k < stars) {
        const p = clamp((t - k * 0.13) / 0.3, 0, 1);
        if (p > 0) {
          // easeOutBack 的轻微回弹，点亮时有“啵”一下的手感
          const e = 1 + 2.2 * Math.pow(p - 1, 3) + 1.2 * Math.pow(p - 1, 2);
          this.drawStar(scx, cy, (size / 2) * Math.max(0.05, e), true, U.light);
        }
      }
    }
  }

  runStarAnim() {
    const raf = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (fn) => setTimeout(fn, 16);
    const tick = () => {
      if (!this.result || this.kStoryExpand) { this.starAnimOn = false; return; }
      const t = Date.now() - this.starAnimStart;
      this.draw();
      if (t < 1300) raf(tick);
      else { this.starAnimOn = false; this.draw(); }
    };
    raf(tick);
  }

  drawError() {
    const W = this.W, H = this.H;
    ctx.fillStyle = 'rgba(8,12,24,.86)';
    ctx.fillRect(0, 0, W, H);
    const cw = Math.min(W - 40, 330);
    const ch = 210;
    const x = (W - cw) / 2, y = (H - ch) / 2;
    this.fillRound(x, y, cw, ch, 16, 'rgba(16,27,46,.98)');
    this.strokeRound(x, y, cw, ch, 16, 'rgba(255,255,255,.42)', 2);
    this.text('进入失败', W / 2, y + 18, 18, C.text, 'center', 'bold');
    this.wrap(this.error, cw - 36, 11).slice(0, 4).forEach((l, i) =>
      this.text(l, x + 18, y + 52 + i * 16, 11, '#ffb3ba'));
    this.chunkyBtn(x + 18, y + 135, cw - 36, 42, '重新进入', {
      top: '#ffe488', bottom: '#efa11f', edge: 5, radius: 14, size: 14, color: '#2a1a02'
    });
    this.hit.retry = { x: x + 18, y: y + 135, w: cw - 36, h: 42 };
    this.textM('检查服务地址 / 网络 / 登录配置', W / 2, y + 186, 9, C.dim);
  }

  drawErrorToastOnly() {
    this.text(this.error, 15, this.H - 65, 10, '#ffb3ba');
  }

  // ---------- input ----------

  onTap(x, y) {
    this.startAudioOnce();
    this.drag = y;
    if (this.idleTip) {
      this.idleTip = false;
      this.draw();
    }
    this.resetIdle();
    // 关卡说明全文浮层优先吃掉点击
    if (this.storySheet) {
      this.storySheet = false;
      this.draw();
      return;
    }
    // 设置浮层优先吃掉点击
    if (this.settings) {
      if (this.inside(this.hit.setClose, x, y)) { this.settings = false; this.draw(); return; }
      if (this.inside(this.hit['set:bgm'], x, y)) return this.toggleBgm();
      if (this.inside(this.hit['set:sfx'], x, y)) return this.toggleSfx();
      return;
    }
    // 排行榜页面
    if (this.scene === 'rank') {
      if (this.inside(this.hit.rankBack, x, y)) {
        this.board = null;
        this.scene = 'select';
        this.draw();
        return;
      }
      if (this.inside(this.hit.rankProfile, x, y)) {
        this.syncDouyinProfile();
        return;
      }
      for (let i = 0; i < 5; i++) {
        if (this.inside(this.hit['rTab:' + i], x, y)) {
          this.board.tab = i;
          this.rankScroll = 0;
          this.draw();
          return;
        }
      }
      this.drag = { y, scroll: this.rankScroll || 0 };
      return;
    }
    // 开始页
    if (this.scene === 'start') {
      if (this.inside(this.hit.startGame, x, y)) {
        this.scene = 'select';
        this.startAudioOnce();
        this.draw();
      }
      return;
    }
    if (this.dialog) {
      if (this.inside(this.hit.dlgCancel, x, y)) return this.closeDialog();
      for (const key of Object.keys(this.hit || {})) {
        if (key.indexOf('pick:') === 0 && this.inside(this.hit[key], x, y)) {
          const name = key.slice(5);
          this.dialog = null;
          return this.clickIndicator(name);
        }
      }
      if (this.inside(this.hit.dlgOk, x, y)) {
        const d = this.dialog;
        this.dialog = null;
        if (d.kind === 'unlock') return this.unlockIndicator(d.name);
        if (d.kind === 'unlockAll') return this.startUnlockAds();
        if (d.kind === 'replayLevel') {
          const lid = d.levelId;
          this.levelIndex = Math.max(0, this.levels.findIndex(l => l.id === lid));
          return this.replayThenStart(lid);
        }
        if (d.kind === 'allDone') return this.openSelect();
        if (d.kind === 'ad') {
          const after = d.after === 'replay' ? () => this.replayLevel() : (d.after === 'start' && d.levelId ? () => this.replayThenStart(d.levelId) : null);
          return this.watchAd(d.item, d.name ? () => this.unlockIndicator(d.name) : after);
        }
        return this.draw();
      }
      return;
    }
    if (this.inside(this.hit.back, x, y)) return this.exitLevel();
    if (this.hit.storyMore && this.inside(this.hit.storyMore, x, y)) {
      this.storySheet = true;
      this.draw();
      return;
    }
    if (this.inside(this.hit.settings, x, y)) {
      this.settings = true;
      this.draw();
      return;
    }
    if (this.sidebar && this.sidebar.show) {
      if (this.inside(this.hit.sidebarClose, x, y)) {
        this.sidebar.show = false;
        this.draw();
        return;
      }
      if (this.inside(this.hit.sidebarAction, x, y)) {
        if (this.sidebar.claimed) return;
        if (this.sidebar.fromSidebar) return this.claimSidebar();
        return this.goSidebar();
      }
      return;
    }
    if (this.inside(this.hit.sidebar, x, y)) return this.openSidebar();
    if (this.error) {
      if (this.inside(this.hit.retry, x, y)) this.boot();
      return;
    }
    if (this.result) {
      if (this.inside(this.hit.toSelect, x, y)) {
        this.openSelect();
      } else if (this.inside(this.hit.again, x, y)) {
        this.replayLevel();
      } else if (this.inside(this.hit.next, x, y)) {
        // 最后一关通关后不再循环回第 1 关，提示全部通关
        if (this.levelIndex + 1 >= this.levels.length) {
          this.dialog = {
            title: '全部通关 🎉',
            text: '五关都打完了，累计资产已经结算。回列表挑一关，再找找历史的感觉。',
            ok: '返回列表',
            cancel: false,
            kind: 'allDone'
          };
          this.draw();
          return;
        }
        this.chooseLevel(this.levels[this.levelIndex + 1].id);
      } else if (this.inside(this.hit.sharePic, x, y)) {
        this.shareResult('picture');
      } else if (this.inside(this.hit.shareVideo, x, y)) {
        if (this.recording) {
          this.stopRecording();
          this.shareMsg = '正在完成录屏，请稍后再点一次';
          this.draw();
          return;
        }
        this.shareResult('video');
      } else if (this.hit.kStory && this.inside(this.hit.kStory, x, y)) {
        // 就地展开/收起故事全文，仍然是同一张结算卡
        this.kStoryExpand = !this.kStoryExpand;
        this.draw();
      }
      return;
    }

    // 选关页：点关卡进入（已通关→耗重演；未解锁→看广告解锁）
    if (this.scene === 'select') {
      if (this.inside(this.hit.pagePrev, x, y)) {
        this.selectPage = Math.max(0, (this.selectPage || 0) - 1);
        this.draw();
        return;
      }
      if (this.inside(this.hit.pageNext, x, y)) {
        this.selectPage = (this.selectPage || 0) + 1;
        this.draw();
        return;
      }
      if (this.inside(this.hit.jumpCurrent, x, y)) {
        const cur = this.currentLevelIndex();
        this.selectPage = Math.floor(cur / 10);
        this.showToast('已定位到第 ' + (cur + 1) + ' 关');
        return;
      }
      if (this.inside(this.hit.follow, x, y)) return this.followDouyin();
      // 添加到桌面必须在 onTouchEnd 里同步调，这里不处理
      for (const key of Object.keys(this.hit || {})) {
        if (key.indexOf('lv:') === 0 && this.inside(this.hit[key], x, y)) {
          return this.chooseLevel(key.slice(3));
        }
      }
      if (this.inside(this.hit.board, x, y)) return this.openRank(0);
      if (this.inside(this.hit.modeFuture, x, y)) {
        this.showToast('分时模式（困难）正在做，先把 K 线练熟');
        return;
      }
      return;
    }
    if (this.busy || !this.state) return;

    // 最后一跳已经展示完，再点一下「→」才进结算页
    if (this.state.finished && this.finalPending) {
      if (this.inside(this.hit.skip, x, y) || this.inside(this.hit.sell, x, y) || this.inside(this.hit.buy, x, y)) {
        const p = this.finalPending;
        this.finalPending = null;
        this.applyResult({ result: p.result, summary: p.summary });
        return;
      }
    }

    // 买 / 继续 压在 K 线区里，先判按钮，别被十字星截走
    if (this.inside(this.hit.buy, x, y)) return this.act('buy');
    if (this.inside(this.hit.sell, x, y)) return this.act('sell');
    if (this.inside(this.hit.skip, x, y)) return this.act('skip');

    // 点 K 线区域：十字星定位
    const g = this.geo;
    if (g && y >= g.mainTop - 6 && y <= g.volBot + 6 && x <= g.x + g.padL + g.pw + 8) {
      this.cross = clamp(Math.floor((x - g.plotLeft) / (g.slotW || 1)), 0, g.n - 1);
      this.draw();
      return;
    }
    for (const key of Object.keys(this.hit || {})) {
      if (key.indexOf('item:') === 0 && this.inside(this.hit[key], x, y)) {
        const item = key.slice(5);
        if (item === 'undo') return this.undoAction();
        if (item === 'replay') return this.replayLevel();
        if (item === 'hint') return this.useHintItem();
      }
    }
    for (const key of Object.keys(this.hit || {})) {
      if (key.indexOf('ind:') === 0 && this.inside(this.hit[key], x, y)) {
        return this.clickIndicator(key.slice(4));
      }
    }
  }

  inside(r, x, y) {
    return !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  // 手指拖动：K 线区十字星跟随（选关页已改为翻页，不再拖动滚动）
  onMove(x, y) {
    if (this.dialog || this.sidebar && this.sidebar.show || this.settings) return;
    if (this.scene === 'rank') {
      if (this.drag && typeof this.drag === 'object' && this.drag.scroll != null) {
        const rows = this.boardRows((this.board && this.board.tab) || 0).length;
        const listTop = this.topPad + 80;
        const viewH = (this.H - 58) - listTop;
        const maxScroll = Math.max(0, rows * 46 - viewH);
        this.rankScroll = clamp(this.drag.scroll + (this.drag.y - y), 0, maxScroll);
        this.draw();
      }
      return;
    }
    if (this.scene !== 'play') return;
    const g = this.geo;
    if (!g || !this.state || this.result) return;
    if (y < g.mainTop - 8 || y > g.volBot + 8) return;
    if (x < g.x + g.padL - 12 || x > g.x + g.padL + g.pw + 12) return;
    const idx = clamp(Math.floor((x - g.plotLeft) / (g.slotW || 1)), 0, g.n - 1);
    if (idx !== this.cross) {
      this.cross = idx;
      this.resetIdle();
      this.draw();
    }
  }

  onEnd(x, y) {
    this.drag = null;
    // tt.addShortcut 要求由用户点击同步触发，只能放在 onTouchEnd 里
    if (x != null && y != null && this.scene === 'select' && !this.dialog && !this.settings &&
      this.inside(this.hit.shortcut, x, y)) {
      this.addShortcutNow();
    }
  }
}

game = new Game();
if (typeof GameGlobal !== 'undefined') GameGlobal.__game = game;
if (typeof window !== 'undefined') window.__game = game;
