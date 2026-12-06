const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(ROOT, 'docs', 'soft-copyright');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

fs.mkdirSync(OUT, { recursive: true });

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function dataUri(file) {
  const buf = fs.readFileSync(file);
  return `data:image/png;base64,${buf.toString('base64')}`;
}

const sourceFiles = [
  'douyin-game/game.js',
  'douyin-game/indicators.js',
  'douyin-game/config.js',
  'server/src/app.js',
  'server/src/engine.js',
  'server/src/market.js',
  'server/src/store.js',
  'server/src/util.js',
  'server/server.js',
  'server/public/admin.html',
];

function sanitizeLine(line) {
  return String(line)
    .replace(/'admin123'/g, "'***'")
    .replace(/"admin123"/g, '"***"')
    .replace(/'dev-secret-change-me'/g, "'***'")
    .replace(/"dev-secret-change-me"/g, '"***"');
}

function readSourceLines() {
  const lines = [];
  for (const rel of sourceFiles) {
    const p = path.join(ROOT, rel);
    if (!fs.existsSync(p)) continue;
    lines.push(`// ===== 文件：${rel} =====`);
    const raw = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    for (const line of raw.split('\n')) {
      lines.push(sanitizeLine(line.replace(/\t/g, '    ')));
    }
    lines.push('');
  }
  return lines;
}

function paginate(lines, size = 50) {
  const pages = [];
  for (let i = 0; i < lines.length; i += size) pages.push(lines.slice(i, i + size));
  return pages;
}

function codeHtml(pages, label, total) {
  const css = `
    @page { size: A4; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #fff; }
    .page {
      width: 210mm; height: 297mm; padding: 11mm 11mm 9mm;
      page-break-after: always; overflow: hidden; position: relative;
      font-family: "Microsoft YaHei", "Microsoft YaHei UI", sans-serif;
    }
    .page:last-child { page-break-after: auto; }
    .hdr {
      display: flex; justify-content: space-between; align-items: baseline;
      font-size: 8pt; color: #222; border-bottom: 0.6pt solid #666;
      padding-bottom: 1.8mm; margin-bottom: 2.8mm;
    }
    .hdr .name { font-weight: 600; letter-spacing: 0.3pt; }
    .hdr .pno { font-size: 7.6pt; color: #333; }
    .code {
      font-family: Consolas, "Cascadia Mono", "Courier New", monospace;
      font-size: 6.55pt; line-height: 4.28mm; color: #111;
      white-space: pre-wrap; word-break: break-all;
    }
    .foot {
      position: absolute; left: 11mm; right: 11mm; bottom: 5.5mm;
      display: flex; justify-content: space-between;
      font-size: 6.8pt; color: #777;
    }
  `;
  const body = pages.map((lines, idx) => `
    <div class="page">
      <div class="hdr">
        <span class="name">牛熊闯关 V1.0 源程序</span>
        <span class="pno">第 ${idx + 1} 页 / 共 ${total} 页</span>
      </div>
      <div class="code">${esc(lines.join('\n'))}</div>
      <div class="foot"><span>计算机软件著作权登记材料</span><span>${label}</span></div>
    </div>`).join('\n');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>牛熊闯关 V1.0 源程序</title><style>${css}</style></head><body>${body}</body></html>`;
}

function manualHtml(pages) {
  const css = `
    @page { size: A4; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #fff; }
    .page {
      width: 210mm; height: 297mm; padding: 17mm 18mm 13mm;
      page-break-after: always; overflow: hidden; position: relative;
      font-family: "Microsoft YaHei", "Microsoft YaHei UI", sans-serif;
      font-size: 10.2pt; line-height: 6.35mm; color: #111;
    }
    .page:last-child { page-break-after: auto; }
    .hdr {
      display: flex; justify-content: space-between; align-items: baseline;
      font-size: 8.6pt; color: #222; border-bottom: 0.6pt solid #777;
      padding-bottom: 2mm; margin-bottom: 4mm;
    }
    .hdr .name { font-weight: 600; }
    .foot {
      position: absolute; left: 18mm; right: 18mm; bottom: 7mm;
      display: flex; justify-content: space-between;
      font-size: 8pt; color: #666;
    }
    h1 { font-size: 20pt; line-height: 1.35; margin: 0 0 4mm; letter-spacing: 0.5pt; }
    h2 { font-size: 12.5pt; line-height: 1.4; margin: 4.5mm 0 2mm; color: #111; }
    h3 { font-size: 10.8pt; line-height: 1.4; margin: 3mm 0 1.4mm; color: #222; }
    p { margin: 0 0 2.1mm; text-align: justify; }
    ul, ol { margin: 0 0 2.4mm 5.5mm; padding: 0; }
    li { margin: 0 0 1.1mm; }
    .meta { color: #444; font-size: 9.4pt; margin-bottom: 2mm; }
    .lead { padding: 3mm 4mm; background: #f4f6f8; border-left: 2.2mm solid #304ffe; margin: 2mm 0 4mm; }
    .note { font-size: 9.2pt; color: #555; }
    table { width: 100%; border-collapse: collapse; margin: 2mm 0 4mm; font-size: 9.2pt; }
    th, td { border: 0.5pt solid #bbb; padding: 1.6mm 2mm; vertical-align: top; }
    th { background: #f1f3f5; font-weight: 600; text-align: left; }
    figure { margin: 3mm auto 3mm; text-align: center; page-break-inside: avoid; }
    figure img { width: 72mm; border: 0.5pt solid #bbb; }
    figcaption { font-size: 8.8pt; color: #555; margin-top: 1.2mm; }
    .two-col { display: flex; gap: 4mm; align-items: flex-start; }
    .two-col > div { flex: 1; }
    .small { font-size: 9pt; }
    .kbd { font-family: Consolas, monospace; font-size: 9pt; background: #f5f5f5; padding: 0 1mm; }
  `;
  const body = pages.map((content, idx) => `
    <div class="page">
      <div class="hdr"><span class="name">牛熊闯关 V1.0 说明书</span><span>第 ${idx + 1} 页 / 共 ${pages.length} 页</span></div>
      ${content}
      <div class="foot"><span>计算机软件著作权登记材料</span><span>牛熊闯关 V1.0</span></div>
    </div>`).join('\n');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>牛熊闯关 V1.0 说明书</title><style>${css}</style></head><body>${body}</body></html>`;
}

function infoHtml(pages) {
  const css = `
    @page { size: A4; margin: 0; }
    html, body { margin: 0; padding: 0; background: #fff; }
    .page {
      width: 210mm; height: 297mm; padding: 16mm 18mm 13mm;
      page-break-after: always; overflow: hidden; position: relative;
      font-family: "Microsoft YaHei", sans-serif; font-size: 10.2pt; line-height: 6.2mm;
    }
    .page:last-child { page-break-after: auto; }
    .hdr { display:flex; justify-content:space-between; border-bottom:.6pt solid #777; padding-bottom:2mm; margin-bottom:4mm; font-size:8.6pt; }
    .hdr .name { font-weight:600; }
    h1 { font-size:19pt; margin:0 0 3mm; }
    h2 { font-size:12pt; margin:4mm 0 2mm; }
    table { width:100%; border-collapse:collapse; font-size:9.4pt; margin:2mm 0 4mm; }
    th,td { border:.5pt solid #aaa; padding:1.8mm 2mm; vertical-align:top; }
    th { width:28%; background:#f2f4f6; text-align:left; font-weight:600; }
    p { margin:0 0 2mm; }
    ul { margin:0 0 3mm 5mm; padding:0; }
    li { margin-bottom:1mm; }
    .foot { position:absolute; left:18mm; right:18mm; bottom:7mm; display:flex; justify-content:space-between; font-size:8pt; color:#666; }
  `;
  const body = pages.map((content, idx) => `
    <div class="page"><div class="hdr"><span class="name">牛熊闯关 V1.0 软著登记信息表</span><span>第 ${idx + 1} 页 / 共 ${pages.length} 页</span></div>${content}<div class="foot"><span>申请人提交前请核对身份证与平台实名信息</span><span>2026-12-04</span></div></div>`).join('\n');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>牛熊闯关 V1.0 软著登记信息表</title><style>${css}</style></head><body>${body}</body></html>`;
}

function printPdf(htmlPath, pdfPath) {
  execFileSync(EDGE, [
    '--headless=new',
    '--disable-gpu',
    '--no-pdf-header-footer',
    '--allow-file-access-from-files',
    `--print-to-pdf=${pdfPath}`,
    pathToFileURL(htmlPath).href,
  ], { stdio: 'pipe' });
}

const src = readSourceLines();
const fullPages = paginate(src, 53);
fs.writeFileSync(path.join(OUT, 'source-full.html'), codeHtml(fullPages, '完整源程序', fullPages.length));
printPdf(path.join(OUT, 'source-full.html'), path.join(OUT, '牛熊闯关V1.0-源程序-完整.pdf'));

const submitPages = fullPages.length >= 60
  ? fullPages.slice(0, 30).concat(fullPages.slice(-30))
  : fullPages;
fs.writeFileSync(path.join(OUT, 'source-submit.html'), codeHtml(submitPages, '前30页与后30页', submitPages.length));
printPdf(path.join(OUT, 'source-submit.html'), path.join(OUT, '牛熊闯关V1.0-源程序-前30后30页.pdf'));

const imgDefault = dataUri(path.join(ROOT, 'assets', 'ui-preview-default.png'));
const imgMacd = dataUri(path.join(ROOT, 'assets', 'ui-preview-macd.png'));

const manualPages = [
`<h1>牛熊闯关 V1.0 软件说明书</h1>
<p class="meta">软件名称：牛熊闯关　　版本号：V1.0</p>
<p class="meta">开发完成日期：2026 年 12 月 3 日　　首次发表：未发表</p>
<p class="meta">开发方式：独立开发　　权利取得方式：原始取得　　权利范围：全部权利</p>
<div class="lead">本说明书用于计算机软件著作权登记，说明「牛熊闯关」V1.0 的运行环境、登录流程、主界面、关卡窗口、操作规则、指标与道具、结算、榜单接口、管理后台及异常处理。文档内容与实际代码一致。</div>
<h2>一、软件概述</h2>
<p>「牛熊闯关」是一款运行在抖音小游戏环境中的历史 K 线眼力训练软件。玩家观察一段已经发生的历史日 K 线，在若干个决策帧上选择买入、卖出或跳过，系统按典型价成交，计算本局收益、理论最大收益和星级。</p>
<p>软件由三部分组成：抖音小游戏客户端、Node.js 服务端、独立管理后台。客户端用原生 Canvas 绘制 K 线、成交量、均线和指标副图；服务端负责抖音登录换取 openid、关卡下发、逐帧判分、结算、道具库存和榜单；管理后台负责关卡制作、行情抓取、预览和运营配置。</p>
<p>本软件为历史形态训练和娱乐计分工具，不提供证券交易、不接入实时行情、不构成投资建议。</p>
<h2>二、运行环境</h2>
<p><b>客户端：</b>抖音、抖音极速版等支持小游戏的抖音系 App；竖屏；支持 <span class="kbd">tt.createCanvas</span>、<span class="kbd">tt.login</span>、<span class="kbd">tt.request</span>、<span class="kbd">tt.onTouchStart</span> 的基础库版本。</p>
<p><b>服务端：</b>Node.js 18 及以上；不依赖第三方 npm 包；开发环境使用 JSON 文件存储，生产环境预留 MySQL 适配；部署在抖音云容器服务，区分 dev 与 prod 环境。</p>
<p><b>管理后台：</b>现代浏览器；与服务端同源访问 <span class="kbd">/admin</span>；管理员使用口令登录，所有管理接口统一前缀 <span class="kbd">/api/admin/</span>。</p>
<h2>三、开发技术</h2>
<p>客户端使用 JavaScript 与 Canvas 2D 绘制；服务端使用 Node.js 标准库；数据以 JSON 文件持久化；行情抓取使用腾讯行情不复权日 K；指标计算在服务端完成；接口使用 HTTP JSON，登录后使用 Bearer Token 鉴权。</p>`,

`<h1>四、安装、启动与登录</h1>
<h2>4.1 客户端启动</h2>
<p>玩家在抖音内打开小游戏后，客户端初始化画布、读取本地 token，并请求关卡列表。若本地没有有效 token，则先进入登录流程；若服务端返回维护模式，客户端展示“稍后再来”提示。</p>
<h2>4.2 抖音登录</h2>
<ol>
<li>客户端调用 <span class="kbd">tt.login</span> 获取临时 <span class="kbd">code</span>。</li>
<li>客户端把 <span class="kbd">code</span> 发送到服务端 <span class="kbd">POST /api/login</span>。</li>
<li>服务端调用抖音 <span class="kbd">jscode2session</span> 接口，用 AppID 与 AppSecret 换取 <span class="kbd">openid</span>。</li>
<li>服务端签发自有 token，返回给客户端；客户端保存 token，后续请求带 <span class="kbd">Authorization: Bearer &lt;token&gt;</span>。</li>
<li>若 openid 首次出现，服务端创建用户记录，并初始化道具库存。</li>
</ol>
<h2>4.3 开发联调</h2>
<p>没有真实 AppID 时，可在服务端设置 <span class="kbd">MOCK_LOGIN=1</span>，用登录 code 生成模拟 openid，便于本地联调；正式环境必须设置 <span class="kbd">MOCK_LOGIN=0</span>，并配置真实 AppID 与 AppSecret。</p>
<h2>4.4 首次进入</h2>
<p>登录成功后，客户端请求 <span class="kbd">GET /api/levels</span> 获取可用关卡；进入关卡时请求 <span class="kbd">POST /api/run/start</span>，服务端返回本局背景 K 线、第一帧、提示次数和道具库存。客户端不持有未来帧，避免提前看到答案。</p>
<div class="lead">安全要求：AppSecret 只保存在服务端环境变量中，不下发客户端，不写入代码仓库；管理后台口令同样只通过环境变量配置。</div>`,

`<h1>五、主界面</h1>
<p>主界面采用竖屏布局，从上到下依次为标题区、关卡信息、K 线主图、指标切换栏、决策进度、资产栏、道具栏、操作提示和合规提示。</p>
<ul>
<li><b>标题区：</b>显示游戏名「牛熊闯关」、副标题“看历史 K 线 · 做 5 跳决策”、右上角剩余提示次数。</li>
<li><b>关卡信息：</b>显示第几关、关卡名称、默认展示根数、决策跳数。</li>
<li><b>K 线主图：</b>绘制日 K、MA5/MA10/MA20、成交量；指标解锁后可在主图叠加 BOLL/EXPMA，或在下方增加 MACD/KDJ/RSI 副图。</li>
<li><b>操作区：</b>买入、跳过、卖出三个按钮浮在主图左下角，半透明显示，不遮挡最新一根 K 线。</li>
<li><b>决策进度：</b>用圆点表示当前帧与总帧数，当前帧高亮。</li>
<li><b>资产栏：</b>显示总资产、浮动收益、持仓状态（空仓/持股）。</li>
<li><b>道具栏：</b>提示、反悔、重演三个道具，显示图标与剩余数量。</li>
<li><b>合规提示：</b>底部固定“历史形态训练，仅供娱乐，不构成投资建议”。</li>
</ul>
<figure><img src="${imgDefault}" alt="默认界面"><figcaption>图 1　主界面默认状态：K 线、成交量、MA、决策进度、资产与道具栏</figcaption></figure>`,

`<h1>六、关卡与 K 线窗口</h1>
<h2>6.1 关卡结构</h2>
<p>每个关卡由一只标的的一段历史日 K 线组成。后台配置的开始日期和结束日期定义“整段窗口”，不是只定义背景。服务端按窗口抓取全部日 K，默认展示前 20 根作为背景，剩余 K 线组成决策区。</p>
<p>决策区按“每跳根数”切分，每一跳可以包含 1 根或多根 K 线；所有跳的根数之和必须等于“窗口总根数减 20”。例如窗口 37 根、默认展示 20 根，则决策区 17 根；配置 5 跳时可切成 4、4、3、3、3 根。</p>
<h2>6.2 逐帧下发</h2>
<p>开局时客户端只收到背景 K 线和第 1 帧；玩家每完成一次买入、卖出或跳过，服务端校验帧号后返回下一帧。未来帧不下发，客户端无法提前看到答案。帧号不匹配、重复提交或跨账号请求会被服务端拒绝。</p>
<h2>6.3 前台信息</h2>
<p>前台不显示个股名称、股票代码和实时行情，只展示历史 K 线形态、关卡名称和操作提示；管理后台保留标的代码与数据来源，供运营配置和复核使用。</p>
<h2>6.4 数据与指标</h2>
<p>服务端抓取日 K 后计算 MA5/10/20、EMA12/26、MACD、KDJ、RSI14、BOLL、ATR14 和成交量均线。抓取结果落盘留存，关卡保存后写入关卡库；客户端按需绘制，不重复请求原始行情。</p>
<div class="lead">窗口根数由开始/结束日期自动决定，后台不再单独填写“背景 K 线根数”；默认展示固定为 20 根。</div>`,

`<h1>七、操作规则</h1>
<h2>7.1 初始状态</h2>
<p>每局初始资金为 100，空仓开始。玩家在每一帧只能选择买入、卖出或跳过中的一种操作；操作后立即进入下一帧。</p>
<h2>7.2 买入与卖出</h2>
<ul>
<li><b>买入：</b>满仓买入，成交价为该帧典型价，即（最高价 + 最低价 + 收盘价）/ 3。</li>
<li><b>卖出：</b>清仓卖出，成交价同样为典型价。</li>
<li><b>跳过：</b>不改变持仓，直接进入下一帧。</li>
<li>已持股不能重复买入；空仓不能卖出；本版本不支持做空、融资和杠杆。</li>
</ul>
<h2>7.3 强制结算</h2>
<p>所有决策帧结束后，如果仍持股，系统按最后一根 K 线的收盘价强制结算。结算在服务端完成，客户端只展示结果。</p>
<h2>7.4 操作反馈</h2>
<p>每次操作后，客户端更新资产、浮动收益、持仓状态和操作日志；若服务端返回 409，客户端保持当前状态并提示“操作无效或帧已变化”，不把失败操作计入成绩。</p>
<h2>7.5 交互位置</h2>
<p>买入、跳过、卖出按钮绘制在 K 线主图内、左下方，采用半透明底板；按钮不覆盖最新一根 K 线，保证玩家能同时看到价格与操作入口。</p>
<div class="lead">所有成交价和收益均由服务端计算，客户端不能自行改分；这保证排行榜和道具消耗的一致性。</div>`,

`<h1>八、指标系统</h1>
<p>指标栏位于 K 线主图下方，可横向滚动。K、VOL、MA 为免费指标，默认可用；MACD、KDJ、BOLL、RSI、EXPMA 为可解锁指标，需要消耗提示次数或提示道具。</p>
<table>
<tr><th>指标</th><th>显示位置</th><th>说明</th></tr>
<tr><td>K</td><td>主图</td><td>日 K 线，红涨绿跌</td></tr>
<tr><td>VOL</td><td>主图下方</td><td>成交量柱与成交量均线</td></tr>
<tr><td>MA</td><td>主图叠加</td><td>MA5、MA10、MA20</td></tr>
<tr><td>MACD</td><td>副图</td><td>DIF、DEA、柱状线</td></tr>
<tr><td>KDJ</td><td>副图</td><td>K、D、J 三线</td></tr>
<tr><td>RSI</td><td>副图</td><td>RSI14</td></tr>
<tr><td>BOLL</td><td>主图叠加</td><td>上轨、中轨、下轨</td></tr>
<tr><td>EXPMA</td><td>主图叠加</td><td>快慢两条指数均线</td></tr>
</table>
<p>解锁一个指标后，该指标在本局剩余帧持续显示；切换回免费指标不消耗次数。指标按钮上显示已解锁标记；未解锁时点击会先走提示逻辑。</p>
<h2>8.1 指标计算</h2>
<p>指标由服务端在关卡制作阶段计算并随关卡下发，客户端只做绘制，避免不同设备计算结果不一致。MACD 使用 12/26/9 参数，KDJ 使用 9/3/3，RSI 使用 14 日，BOLL 使用 20 日与 2 倍标准差。</p>
<h2>8.2 显示约束</h2>
<p>副图最多同时显示一个，避免压缩主图；主图叠加指标可以叠加在 K 线上。指标窗高度按屏幕自适应，保证主图仍有足够的 K 线可视高度。</p>`,

`<h1>九、提示、反悔与历史重演</h1>
<h2>9.1 提示</h2>
<p>每局默认有 1 次免费提示。点击“提示”后，系统解锁下一个尚未解锁的可选指标；免费次数用完后，再点提示会消耗 1 个“提示道具”。免费次数与道具都不足时，服务端返回 409，客户端提示“提示次数不足”。</p>
<h2>9.2 反悔</h2>
<p>反悔用于回退上一步操作，只支持回退一步。使用后恢复上一帧的资产、持仓和帧号，并消耗 1 个“反悔道具”。本局结束后不可使用；没有上一步可回退时，服务端拒绝。</p>
<h2>9.3 历史重演</h2>
<p>历史重演消耗 1 个“重演道具”，随后重新开始当前关卡。当前版本的重演会重置本局分数和决策进度，不保留上一局成绩；该语义在后续版本可能调整，但 V1.0 以本说明书为准。</p>
<h2>9.4 道具库存</h2>
<p>账号首次创建时，提示、反悔、重演各 1 个，保存在服务端用户记录中，跨对局共享。道具消耗在服务端校验并扣减，客户端只展示数量，不能自行增减。</p>
<figure><img src="${imgMacd}" alt="解锁 MACD"><figcaption>图 2　使用提示解锁 MACD 后的界面：主图下方出现 MACD 副图，提示次数变为 0</figcaption></figure>`,

`<h1>十、结算与星级</h1>
<h2>10.1 收益</h2>
<p>本局收益率 =（期末资产 - 100）/ 100，以百分比展示；保留两位小数。若期末资产低于 100，收益为负；高于 100 为正。</p>
<h2>10.2 理论最大收益</h2>
<p>理论最大收益取本局决策窗口内任意两帧的最高典型价与最低典型价之比：最大收益 = 最高典型价 / 最低典型价 - 1。该值用于衡量本关的理论操作空间。</p>
<h2>10.3 星级</h2>
<p>星级 = round（本局收益 / 理论最大收益 × 5）。收益小于等于 0 时星级为 0；计算结果限制在 0 到 5 之间。收益越接近理论最大，星级越高。</p>
<h2>10.4 结算展示</h2>
<p>结算页展示本局收益、理论最大收益、星级、是否强制结算，以及本关最佳成绩。玩家可以重新挑战本关或进入下一关；重演道具可在对局中使用，结算页不提供道具入口。</p>
<h2>10.5 成绩记录</h2>
<p>每局结束后，服务端写入成绩记录，包括 openid、关卡 ID、收益、星级、操作序列和时间。排行榜与个人数据从成绩记录聚合，客户端不能直接写成绩。</p>`,

`<h1>十一、榜单与个人数据</h1>
<h2>11.1 本周收益榜</h2>
<p>服务端按自然周聚合每个用户的本周最佳收益，按收益率从高到低排序，返回前若干名。相同收益按最早达成时间排序，避免重复刷榜占位。</p>
<h2>11.2 总星榜</h2>
<p>总星榜按用户在所有关卡的最佳星级求和排序；未玩关卡不计星。总星相同按最佳收益排序。</p>
<h2>11.3 我的数据</h2>
<p>个人数据接口返回总星、最佳收益、已玩关卡数、各关最佳成绩。客户端在“我的”页面展示；V1.0 以服务端接口和能力为主，榜单入口按版本逐步开放。</p>
<h2>11.4 防重复与一致性</h2>
<p>成绩写入使用服务端生成的 runId 和帧号校验；同一局重复提交只接受第一次有效结算。排行榜读取聚合结果，不直接信任客户端上报的收益或星级。</p>
<div class="lead">榜单数据只用于游戏内娱乐排名，不构成任何投资业绩展示或收益承诺。</div>
<h2>11.5 接口</h2>
<p><span class="kbd">GET /api/rank</span> 返回本周榜与总星榜；<span class="kbd">GET /api/me</span> 返回个人数据；<span class="kbd">GET /api/levels</span> 返回关卡列表。所有接口需要 Bearer Token，未登录返回 401。</p>`,

`<h1>十二、管理后台</h1>
<h2>12.1 登录与总览</h2>
<p>管理员访问 <span class="kbd">/admin</span>，输入管理口令登录。总览展示玩家数、对局数、成绩数、关卡数；左侧为关卡库，右侧为关卡编辑器与运营配置。</p>
<h2>12.2 关卡 ID</h2>
<p>关卡 ID 自动生成，后台只读。新建关卡时，系统扫描现有最大编号并按 <span class="kbd">Lxxx</span> 递增，例如已有 L005 时新建为 L006；保存后不可在前台修改 ID。</p>
<h2>12.3 基础字段</h2>
<ul>
<li><b>关卡名称：</b>玩家可见的名称，例如“步步登高”“高台跳水”。</li>
<li><b>股票代码：</b>仅后台可见，用于抓取历史行情。</li>
<li><b>开始日期 / 结束日期：</b>定义整段 K 线窗口，不是只定义背景。</li>
<li><b>提示次数：</b>免费提示次数，默认 1；第 2 次起消耗提示道具。</li>
<li><b>每跳 K 线根数：</b>逗号分隔；留空时由系统按决策区根数自动均分。</li>
<li><b>可选指标：</b>勾选玩家可花提示解锁的指标；K/VOL/MA 始终免费。</li>
<li><b>形态解读 / 备注：</b>后台运营备注，前台是否展示由配置决定；不要写个股名或收益承诺。</li>
</ul>
<p>V1.0 已删除“形态标签”和“背景 K 线根数”输入：列表和编辑器只保留关卡名称；默认展示固定 20 根，窗口根数由日期自动计算。</p>`,

`<h1>十三、后台窗口与运营配置</h1>
<h2>13.1 抓取与预览</h2>
<p>管理员输入股票代码、开始日期、结束日期后点击“抓取并预览”。服务端抓取区间内全部日 K，计算指标，返回窗口总根数、默认展示根数、决策区根数和自动切分结果。预览区显示 K 线、指标值和“窗口 K 线 N 根 · 默认展示 20 根 · 决策 M 跳”。</p>
<h2>13.2 窗口校验</h2>
<p>保存前校验：窗口总根数必须大于 20；每跳根数之和必须等于“窗口总根数减 20”；每跳至少 1 根；跳数必须与配置的决策帧数一致。校验失败时后台提示具体差额，不写入关卡库。</p>
<h2>13.3 运营配置</h2>
<p>后台可配置游戏公告、排行榜开关和维护模式；保存后立即生效，不需要发版。维护模式开启时，玩家端暂停开局并展示提示。</p>
<h2>13.4 数据存储</h2>
<p>开发环境关卡、用户、成绩、道具库存保存在 JSON 文件；每次抓取的原始行情单独落盘，便于复核。生产环境计划切换 MySQL，表结构包含用户、关卡、对局、成绩和道具库存；切换不影响客户端接口。</p>
<div class="lead">云端 dev 环境的服务模式为游戏 API，管理后台默认不对外暴露；关卡制作在受控后台完成，避免玩家直接访问管理接口。</div>`,

`<h1>十四、异常处理</h1>
<table>
<tr><th>场景</th><th>服务端行为</th><th>客户端提示</th></tr>
<tr><td>未登录或 token 失效</td><td>返回 401</td><td>重新登录</td></tr>
<tr><td>关卡为空</td><td>返回空列表</td><td>服务端暂无关卡</td></tr>
<tr><td>帧号不匹配</td><td>返回 409</td><td>本局状态已变化，请重新进入</td></tr>
<tr><td>重复买入 / 空仓卖出</td><td>返回 409</td><td>当前操作不可用</td></tr>
<tr><td>提示次数与道具不足</td><td>返回 409</td><td>提示次数不足</td></tr>
<tr><td>反悔无上一步</td><td>返回 409</td><td>没有可反悔的操作</td></tr>
<tr><td>维护模式</td><td>返回 503</td><td>稍后再来</td></tr>
<tr><td>抖音登录换取 openid 失败</td><td>返回 401/500</td><td>登录失败，请重试</td></tr>
</table>
<h2>14.1 日志与排查</h2>
<p>服务端把关键请求、错误码和异常堆栈输出到 stdout/stderr；抖音云自动收集日志。排查顺序为：检查 <span class="kbd">/api/health</span>、检查环境变量、检查域名与证书、检查关卡文件和用户记录。</p>
<h2>14.2 数据恢复</h2>
<p>JSON 文件每日备份；正式环境切换 MySQL 后使用数据库备份。成绩和道具库存以服务端为准，客户端本地缓存只用于展示，不参与判分。</p>`,

`<h1>十五、合规声明</h1>
<p>本软件为历史 K 线形态训练和娱乐计分工具，不提供证券投资咨询、不荐股、不承诺收益、不代客理财，也不提供任何交易下单功能。</p>
<p>软件不接入实时行情，不使用未来数据；所有关卡均使用已经发生的历史日 K。行情数据在开发阶段用于内部制作与验证，正式商用前需取得合法授权或替换为合成数据。</p>
<p>软件不包含内购、会员、充值、提现功能；V1.0 不接入广告变现，后续如接入广告需另行完成平台广告能力接入和隐私合规配置。</p>
<p>软件不收集与游戏无关的个人信息；抖音登录仅使用 openid 识别账号，服务端不保存手机号、身份证号、通讯录等敏感信息。管理后台口令和 AppSecret 只保存在服务端环境变量中。</p>
<p>玩家应理性娱乐，不应将游戏结果作为投资依据。软件上线前需完成计算机软件著作权登记、小游戏备案和 ICP 备案，具体以监管部门和平台要求为准。</p>
<div class="lead">本说明书不构成法律意见；软著、备案和上线材料请以中国版权保护中心和抖音开放平台的最新要求为准。</div>`,

`<h1>十六、版本记录与材料清单</h1>
<h2>16.1 版本记录</h2>
<table>
<tr><th>版本</th><th>日期</th><th>内容</th></tr>
<tr><td>V1.0</td><td>2026-12-03</td><td>首个登记版本：抖音登录、动态关卡、20 根背景 K 线、逐帧决策、买卖/跳过、指标解锁、提示/反悔/重演、结算星级、榜单接口、管理后台、真实行情抓取。</td></tr>
</table>
<h2>16.2 源程序文件</h2>
<p>本版本源程序共 10 个文件、3126 行，主要包括：</p>
<ul>
<li><span class="kbd">douyin-game/game.js</span>：客户端主循环、K 线绘制、操作与道具交互。</li>
<li><span class="kbd">douyin-game/indicators.js</span>：客户端指标绘制。</li>
<li><span class="kbd">douyin-game/config.js</span>：客户端版本与接口配置。</li>
<li><span class="kbd">server/src/app.js</span>：HTTP 路由、登录、关卡、对局、道具、榜单接口。</li>
<li><span class="kbd">server/src/engine.js</span>：逐帧判分、结算、星级。</li>
<li><span class="kbd">server/src/market.js</span>：行情抓取、窗口切分、指标计算。</li>
<li><span class="kbd">server/src/store.js</span>：用户、关卡、成绩、道具库存。</li>
<li><span class="kbd">server/src/util.js</span>：通用工具。</li>
<li><span class="kbd">server/server.js</span>：服务启动入口。</li>
<li><span class="kbd">server/public/admin.html</span>：管理后台页面。</li>
</ul>
<p class="note">提交材料：本说明书 PDF、源程序 PDF（前 30 页与后 30 页，共 60 页）、申请人身份证、中国版权保护中心实名账号。</p>`
];

fs.writeFileSync(path.join(OUT, 'manual.html'), manualHtml(manualPages));
printPdf(path.join(OUT, 'manual.html'), path.join(OUT, '牛熊闯关V1.0-软件说明书.pdf'));

const infoPages = [
`<h1>牛熊闯关 V1.0 软著登记信息表</h1>
<p>用途：在中国版权保护中心“计算机软件著作权登记申请（R11）”在线填报时逐项复制。带 * 的字段为申请必填项，最终以系统表单为准。</p>
<table>
<tr><th>软件全称 *</th><td>牛熊闯关</td></tr>
<tr><th>软件简称</th><td>无（如系统强制填写，可填“牛熊闯关”）</td></tr>
<tr><th>版本号 *</th><td>V1.0</td></tr>
<tr><th>著作权人 *</th><td>申请人本人（姓名、身份证号与抖音开放平台个人实名一致）</td></tr>
<tr><th>开发完成日期 *</th><td>2026-12-03</td></tr>
<tr><th>首次发表日期</th><td>未发表</td></tr>
<tr><th>发表状态</th><td>未发表</td></tr>
<tr><th>权利取得方式 *</th><td>原始取得</td></tr>
<tr><th>权利范围 *</th><td>全部权利</td></tr>
<tr><th>开发方式</th><td>独立开发</td></tr>
<tr><th>软件分类</th><td>游戏软件（如系统无此分类，选应用软件）</td></tr>
<tr><th>编程语言</th><td>JavaScript、HTML、CSS</td></tr>
<tr><th>源程序量</th><td>3126 行，10 个源文件</td></tr>
<tr><th>硬件环境</th><td>支持抖音小游戏的智能手机；服务端 x86_64 云主机</td></tr>
<tr><th>软件环境</th><td>抖音客户端；Node.js 18+；开发环境 JSON 存储，生产环境预留 MySQL 8.0</td></tr>
</table>
<h2>主要功能（可复制，约 280 字）</h2>
<p>本软件是一款运行在抖音小游戏环境中的历史 K 线眼力训练游戏。玩家观察一段已经发生的历史日 K 线，在多个决策帧上选择买入、卖出或跳过，系统按典型价成交，计算收益、理论最大收益和星级。软件包含抖音登录、动态关卡、20 根背景 K 线、逐帧决策、K/VOL/MA 免费指标、MACD/KDJ/BOLL/RSI/EXPMA 可解锁指标、提示/反悔/历史重演三类道具、结算与星级、周榜与总星榜接口，以及独立管理后台。后台支持关卡 ID 自动生成、按日期抓取真实日 K、窗口根数自动计算、每跳根数配置、预览和保存。所有判分与道具扣减在服务端完成，客户端只负责展示和操作。</p>`,

`<h1>提交材料与入口</h1>
<h2>一、提交前准备</h2>
<ul>
<li>申请人身份证正反面彩色照片，边角完整、不反光；姓名与抖音开放平台个人实名一致。</li>
<li>中国版权保护中心账号已完成实名认证。</li>
<li>源程序 PDF：使用本目录《牛熊闯关V1.0-源程序-前30后30页.pdf》，共 60 页。</li>
<li>软件说明书 PDF：使用本目录《牛熊闯关V1.0-软件说明书.pdf》。</li>
<li>在线申请表：按本目录《牛熊闯关V1.0-软著登记信息表.pdf》逐项填写。</li>
</ul>
<h2>二、官方入口</h2>
<p>注册/实名：<b>https://register.ccopyright.com.cn/register.html#/identity</b></p>
<p>登录：<b>https://register.ccopyright.com.cn/login.html</b></p>
<p>软件登记：<b>https://register.ccopyright.com.cn/registration.html#/registerSoft</b></p>
<p>进入“计算机软件著作权登记申请（R11）”，点击“立即登记”，按系统提示填写并上传材料。官方登记费自 2017 年起停征；普通审查通常 30–60 个工作日，加急费用另计。</p>
<h2>三、提交后</h2>
<ul>
<li>保存受理号，留意补正通知；补正一般需在 30 日内处理。</li>
<li>证书下来后，再到抖音开放平台“设置 → 基础设置 → 完善信息”上传软著，并把小游戏名称改为「牛熊闯关」。</li>
<li>名称审核通过后再做 ICP 备案；不要先用「穿越牛熊」提交 ICP，否则改名后要重新备案。</li>
</ul>
<div class="lead">注意：抖音开放平台只是上传软著证书用于小游戏资质，不是版权登记机关；软著必须在中国版权保护中心提交。</div>`
];

fs.writeFileSync(path.join(OUT, 'info.html'), infoHtml(infoPages));
printPdf(path.join(OUT, 'info.html'), path.join(OUT, '牛熊闯关V1.0-软著登记信息表.pdf'));

console.log(JSON.stringify({
  sourceLines: src.length,
  fullPages: fullPages.length,
  submitPages: submitPages.length,
  manualPages: manualPages.length,
  out: OUT
}, null, 2));
