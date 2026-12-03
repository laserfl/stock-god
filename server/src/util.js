const crypto = require('crypto');

function nowIso() {
  return new Date().toISOString();
}

function round(n, digits = 2) {
  const p = 10 ** digits;
  return Math.round(n * p) / p;
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function randomId(bytes = 12) {
  return crypto.randomBytes(bytes).toString('base64url');
}

function sha256(s) {
  return crypto.createHash('sha256').update(String(s)).digest('hex');
}

function hmac(secret, body) {
  return crypto.createHmac('sha256', secret).update(body).digest('base64url');
}

function signToken(secret, payload, ttlSeconds) {
  const body = Buffer.from(JSON.stringify({
    ...payload,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds
  })).toString('base64url');
  return `${body}.${hmac(secret, body)}`;
}

function verifyToken(secret, token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expect = hmac(secret, body);
  if (sig.length !== expect.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!payload || typeof payload.exp !== 'number' || payload.exp < Date.now() / 1000) return null;
  return payload;
}

function weekKey(date = new Date()) {
  // 按北京时间自然周（周一到周日）
  const bj = new Date(date.getTime() + 8 * 3600 * 1000);
  const d = new Date(Date.UTC(bj.getUTCFullYear(), bj.getUTCMonth(), bj.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function sanitizeNickname(name) {
  const s = String(name || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 12);
  if (!s) return '';
  if (/官方|抖音|字节|客服|管理员|习近平|色情|赌博|彩票|代练/.test(s)) return '';
  return s;
}

function defaultNickname(openid) {
  const tail = sha256(openid).slice(0, 4).toUpperCase();
  return `股友${tail}`;
}

module.exports = {
  nowIso, round, clamp, randomId, sha256, signToken, verifyToken, weekKey,
  sanitizeNickname, defaultNickname
};
