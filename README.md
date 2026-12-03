# 牛熊闯关（stock-god）

抖音小游戏「牛熊闯关」的工程骨架。当前版本 **0.2.0**：服务端登录/关卡/逐帧判分/结算/榜单、管理后台 HTML、真实 K 线抓取与常用指标已跑通，附浏览器可玩演示页。

> **主体路线（2026-12-03 调整为个人 + 纯广告）**：不注册公司，首版只做广告，不做内购/会员/道具购买。个人可以发布小游戏并结算广告收益，但**软著、小游戏备案、ICP 核准仍然必须做**；主体认证后不能更换，后续要做内购只能注册公司并重开游戏。
>
> 现状：1 关真实 K 线（L001 步步登高），浏览器演示使用模拟登录；抖音 `tt.login` 与抖音云部署在 W3 接入。管理后台：`/admin`。

## 目录

```
stock-god/
├─ server/                 Node 服务（零第三方依赖，Node 18+）
│  ├─ src/app.js           HTTP 路由
│  ├─ src/engine.js        逐帧判分 / 理论最大收益 / 星级
│  ├─ src/market.js        腾讯日 K 抓取 / 校验 / 切片 / 落盘
│  ├─ src/indicators.js    MA/EMA/MACD/KDJ/RSI/BOLL/ATR/量均线
│  ├─ src/store.js         JSON 存储（本地/dev；生产换 MySQL）
│  ├─ src/util.js          token / 周榜 / 昵称清洗
│  ├─ data/levels.json     关卡库
│  ├─ data/market/         抓取后的原始行情留存
│  ├─ public/demo.html     浏览器演示页（Canvas K 线 + 5 帧操作）
│  ├─ public/admin.html    管理后台（抓数/指标/关卡/配置）
│  └─ test/                API 与指标/行情测试
├─ douyin-game/            抖音原生小游戏壳（Canvas + tt.login + tt.request）
├─ tools/
│  ├─ import-legacy.js     旧关卡导入
│  └─ legacy-levels.js     交接来的原始关卡
├─ docs/
│  └─ 90天路线图.md
└─ assets/                 演示截图
```

## 本地运行

```bash
cd server
node dev.js
```

- 演示页：`http://127.0.0.1:8080/demo`
- 管理后台：`http://127.0.0.1:8080/admin`（默认密码 `admin123`，生产必须改）
- 测试：

```bash
cd server
npm test
# [PASS] stock-god API tests
# [PASS] stock-god market/indicator tests
```

## 环境变量

| 变量 | 说明 | 默认 |
|---|---|---|
| `PORT` | 监听端口 | 8080 |
| `DATA_DIR` | 用户/对局/成绩 JSON 目录 | `server/data` |
| `LEVELS_FILE` | 关卡库路径 | `server/data/levels.json` |
| `TOKEN_SECRET` | 自有 token 的 HMAC 密钥 | `dev-secret-change-me`（生产必须换） |
| `ADMIN_PASSWORD` | 管理后台密码 | `admin123`（生产必须换） |
| `MOCK_LOGIN` | `1` 时跳过抖音 code2session | 关 |
| `DOUYIN_APPID` | 抖音小游戏 AppID | 空 |
| `DOUYIN_SECRET` | 抖音小游戏 AppSecret | 空 |
| `SERVICE_MODE` | `all`/`game`/`admin`；云端拆两套时用 | `all` |

## Docker 与云端

根目录有 `Dockerfile` 和 `docker/entrypoint.sh`，服务端零第三方依赖，镜像启动时把 `levels.json` 播种到 `/data`，不播种测试用户数据。

```bash
docker build -t stock-god-api .
docker run -p 8080:8080 \
  -e SERVICE_MODE=all \
  -e TOKEN_SECRET=change-me \
  -e ADMIN_PASSWORD=change-me \
  -v stockgod-data:/data \
  stock-god-api
```

云端拆两套时：

- `game-api`：`SERVICE_MODE=game`，只暴露玩家接口。
- `admin-api`：`SERVICE_MODE=admin`，只暴露 `/admin` 和 `/api/admin/*`。
- 两套必须共享同一个数据库；当前 JSON 存储只适合单实例 dev，不能直接当生产双实例。

## 已跑通的接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 健康检查，返回关卡数与当前周 |
| POST | `/api/login` | `{code}` → 抖音 code2session（dev 为 mock）→ 自有 token |
| GET | `/api/me` | 昵称、总星、最佳收益、已玩关卡 |
| GET | `/api/levels` | 关卡列表 + 我的最佳星级/收益 |
| POST | `/api/run/start` | `{levelId}` → 返回 20 根背景 + 第 1 帧，**不下发未来 K 线** |
| POST | `/api/run/step` | `{runId,frame,action}`，action=`buy/sell/skip`，服务端判分 |
| GET | `/api/rank` | 本周收益榜 + 总星榜 + 我的排名 |
| POST | `/api/admin/login` | 管理员密码 → admin token |
| GET | `/api/admin/overview` | 用户/对局/成绩/关卡统计 |
| GET | `/api/admin/levels` | 完整关卡（含 source，玩家端不可见） |
| GET | `/api/admin/levels/:id` | 单关完整数据 + 指标快照 + 决策窗口 |
| POST | `/api/admin/levels` | 新增/更新关卡（校验 K 线与帧窗口） |
| POST | `/api/admin/market/preview` | `{code,start,end,before}` 抓真实日 K，返回全量 K 线 + 指标 |
| GET | `/api/admin/market/datasets` | 已留存的行情数据列表 |
| POST | `/api/admin/config` | 公告/榜单开关/维护模式 |

## 真实 K 线抓取（管理后台）

1. 输入 6 位股票代码、开始日期（第 1 帧）、结束日期（第 5 帧）、背景根数（10–60）。
2. 点「抓取并预览」：服务端请求腾讯不复权日 K，校验高低价与日期，切出 20 根背景 + 5 帧决策。
3. 自动计算并展示 MA5/10/20、EMA12/26、MACD、KDJ、RSI14、BOLL、ATR14、VOL MA5/10。
4. 抓取成功即把原始行情写进 `server/data/market/`，文件名含标的与窗口，便于留存/复现。
5. 点「保存关卡」写入 `server/data/levels.json`；玩家端只看到形态、日期、背景 K 线，不显示代码/名称。

**注意**：腾讯行情接口没有商用授权，当前只用于开发验证。上线前必须换成有授权的数据源或合成数据，否则有法律风险。

## 游戏规则（当前实现）

- 每关：背景 K 线 + 5 帧决策，玩家在每帧选择 **买入 / 卖出 / 跳过**。
- 初始资金 100，满仓买入、清仓卖出，成交价用典型价 `(high+low+close)/3`。
- 结束时仍持股，按最后一根收盘价强制结算。
- 收益 = `(期末资产 - 100) / 100`。
- 理论最大收益 = 5 帧内任意两帧的 `最高典型价 / 最低典型价 - 1`。
- 星级 = `round(收益 / 理论最大 * 5)`，收益 ≤ 0 为 0 星，最高 5 星。
- 判分、强制结算、理论最大值全在服务端；客户端只拿已揭示的 K 线。

## 演示页说明

- `?auto=result`：自动买入→卖出→跳过，直接看结算页。
- `?auto=skip`：全部跳过，看 0 星结算。
- `?debug=1`：把视口/元素坐标写进 `document.title`，用于无头截图排查。
- 浏览器演示是模拟登录；抖音内为 `tt.login` + 服务端 `code2session`。

## 抖音原生小游戏

入口在 `douyin-game/`：`game.js` + `game.json` + `project.config.json`。当前已实现原生 Canvas 绘制、`tt.login`、加载关卡、买入/卖出/跳过、逐帧结算。`config.js` 默认指向本地 `http://127.0.0.1:8091`，真机/云端要改成 HTTPS 域名。详细步骤见 `douyin-game/README.md`。

## 下一阶段

1. 抖音小游戏 Canvas 壳（已完成 v0.3 骨架，待真机联调）。
2. 10 关关卡库（管理后台批量抓取 + 去标识化）。
3. MySQL 存储适配 + Dockerfile + 抖音云 dev 部署。
4. 抖音 AppID/Secret 接入，真机 `tt.login` 联调。
5. 广告/体力/付费接口预留。

## 合规提醒

- 正式名称：**牛熊闯关**（4 字，纯中文）。
- 主体路线：个人开发者 + 纯广告；主体认证后不能更换，后续内购需公司+版号并重开游戏。
- 纯广告不等于免备案：**软著、小游戏备案、ICP 核准**都要做；软著名称必须与游戏名一致。
- 关卡前台不出现个股名称/代码/实时行情；只展示形态与日期。
- 文案不出现“稳赚、必涨、荐股、收益承诺”；页脚已带“不构成投资建议”。
- 行情数据正式商用前需解决授权；当前数据仅用于内部开发验证。

