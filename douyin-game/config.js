// 抖音小游戏 API 地址配置。
// 当前已切到抖音云 dev 的默认域名；本地服务联调可临时改回 http://127.0.0.1:8091。
// 真机/上传前，需要在开放平台把该域名加入 request 合法域名（或改用 callContainer）。
module.exports = {
  API_BASE: (typeof process !== 'undefined' && process.env && process.env.STOCK_GOD_API_BASE) ||
    'https://1mm5kxg6nteyy-env-zF8VQr0GXl.service.douyincloud.run',
  GAME_NAME: '牛熊闯关',
  VERSION: '0.9.54'
};

