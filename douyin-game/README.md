# 抖音原生小游戏壳（牛熊闯关）

这是抖音小游戏入口，不依赖 App/H5 页面。使用 `tt.createCanvas` 原生绘制，`tt.login` 拿 code，`tt.request` 调服务端。

## 文件

- `game.js`：启动、登录、关卡、K 线绘制、买入/卖出/跳过、结算。
- `game.json`：竖屏、网络超时。
- `project.config.json`：开发者工具工程配置，`appid` 当前为测试号 `testAppId`。
- `config.js`：服务端地址。当前指向本地 `http://127.0.0.1:8091`。

## 本地联调步骤

1. 启动服务端（已开 `MOCK_LOGIN=1`，先不接真实抖音登录）：

```powershell
cd C:\Users\Administrator\Doubao\chats\2026-12-03\new-chat\stock-god\server
$env:PORT='8091'; $env:MOCK_LOGIN='1'; node dev.js
```

2. 打开抖音开发者工具，选择「小游戏」→ 导入 `stock-god\douyin-game`。
3. AppID 选测试号，或先保留 `testAppId`。
4. 在「详情 → 工程配置」勾选「不校验合法域名、web-view、TLS 版本以及 HTTPS 证书」。
5. 编译。正常应看到：登录成功 → 第 1 关 → 20 根背景 + 第 1 帧 → 三个按钮。
6. 点「买入」→「卖出」→「跳过」走完 5 帧，出现结算弹层。

## 真机预览

本地 `127.0.0.1` 在手机上访问不到。两种方式：

- 手机和电脑同一 Wi-Fi，把 `config.js` 的 `API_BASE` 改成 `http://<电脑局域网IP>:8091`，并在开发者工具里关闭域名校验；仅限临时调试。
- 更推荐：先部署抖音云，把 `API_BASE` 改成云端 HTTPS 域名，再真机预览。

## 接真实抖音登录

1. 在抖音开放平台拿到小游戏 `AppID` / `AppSecret`。
2. 把 `project.config.json` 的 `appid` 改成真实 AppID。
3. 服务端启动时配置：

```powershell
$env:DOUYIN_APPID='你的AppID'
$env:DOUYIN_SECRET='你的AppSecret'
$env:MOCK_LOGIN='0'
```

4. 开发者工具/真机点登录，服务端会调用 `jscode2session` 换 openid。
5. 生产环境把 `config.js` 的 `API_BASE` 改成抖音云 HTTPS 地址，并在开放平台「开发设置 → 域名管理」加入 `request` 合法域名。

## 当前未接

- 激励视频广告（等流量主开通后加 `tt.createRewardedVideoAd`）。
- 体力系统、排行榜页面、公告弹层。
- 多关卡选择；目前进入第一关，结算后重开本关。
- 云端部署与 HTTPS 域名。

## 注意

- `project.config.json` 的 `appid` 必须换成真实 AppID 才能上传/提审。
- `config.js` 的地址必须是 HTTPS 才能在正式版请求；本地 HTTP 只能开发工具临时用。
- 前端不展示个股名称/代码，只展示形态和日期。
