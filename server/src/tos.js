'use strict';
// 对象存储（火山 TOS）同步层：把关卡库和账号库放到桶里，容器重启后能拉回来。
// 未配置 TOS_AK/TOS_SK 时全部降级为本地文件，不影响本地开发。

const fs = require('fs');
const path = require('path');

const PREFIX = (process.env.TOS_PREFIX || 'stock-god/').replace(/^\/+/, '');

function config() {
  const accessKeyId = process.env.TOS_AK || '';
  const accessKeySecret = process.env.TOS_SK || '';
  const bucket = process.env.TOS_BUCKET || '';
  if (!accessKeyId || !accessKeySecret || !bucket) return null;
  return {
    accessKeyId,
    accessKeySecret,
    bucket,
    region: process.env.TOS_REGION || 'cn-beijing',
    endpoint: process.env.TOS_ENDPOINT || 'tos-cn-beijing.volces.com',
    requestTimeout: Number(process.env.TOS_TIMEOUT || 20000)
  };
}

let client = null;
function getClient() {
  const cfg = config();
  if (!cfg) return null;
  if (!client) {
    const { TosClient } = require('@volcengine/tos-sdk');
    client = { cfg, tos: new TosClient(cfg) };
  }
  return client;
}

function keyOf(name) {
  return PREFIX + name;
}

async function pullTo(file, name) {
  const c = getClient();
  if (!c) return { ok: false, reason: 'disabled' };
  try {
    const res = await c.tos.getObject({ bucket: c.cfg.bucket, key: keyOf(name) });
    const d = res.data;
    const buf = Buffer.isBuffer(d) ? d
      : Buffer.isBuffer(d && d.content) ? d.content
      : Buffer.from((d && d.content) || d || '');
    fs.writeFileSync(file, buf);
    return { ok: true, bytes: buf.length };
  } catch (e) {
    const status = e.statusCode || e.status;
    if (status === 404 || e.code === 'NoSuchKey') return { ok: false, reason: 'missing' };
    return { ok: false, reason: e.code || e.message };
  }
}

// 只取元信息，用来判断远端是否被别人（别的实例）改过。
async function stat(name) {
  const c = getClient();
  if (!c) return { ok: false, reason: 'disabled' };
  try {
    const res = await c.tos.headObject({ bucket: c.cfg.bucket, key: keyOf(name) });
    const h = res.headers || {};
    return {
      ok: true,
      etag: String(h['etag'] || '').replace(/"/g, ''),
      lastModified: h['last-modified'] || '',
      size: Number(h['content-length'] || 0)
    };
  } catch (e) {
    const status = e.statusCode || e.status;
    if (status === 404 || e.code === 'NoSuchKey') return { ok: false, reason: 'missing' };
    return { ok: false, reason: e.code || e.message };
  }
}

async function putFile(file, name) {  const c = getClient();
  if (!c) return { ok: false, reason: 'disabled' };
  const body = fs.readFileSync(file);
  try {
    await c.tos.putObject({ bucket: c.cfg.bucket, key: keyOf(name), body });
    return { ok: true, bytes: body.length };
  } catch (e) {
    return { ok: false, reason: e.code || e.message };
  }
}

// 写穿：频繁写（每步存档）时合并成一次上传，避免把请求数打爆。
const pending = new Map();
const timers = new Map();
function pushSoon(file, name, delay = 1500) {
  if (!config()) return;
  pending.set(name, file);
  if (timers.has(name)) return;
  timers.set(name, setTimeout(async () => {
    timers.delete(name);
    const f = pending.get(name);
    pending.delete(name);
    if (!f) return;
    const r = await putFile(f, name);
    if (!r.ok && r.reason !== 'disabled') {
      console.error('[tos] push failed', name, r.reason);
    }
  }, delay));
}

// 立即上传（后台改关卡后调用，不等合并窗口）。
async function pushNow(file, name) {
  if (timers.has(name)) {
    clearTimeout(timers.get(name));
    timers.delete(name);
  }
  pending.delete(name);
  return putFile(file, name);
}

module.exports = { config, pullTo, putFile, pushNow, pushSoon, stat, keyOf, PREFIX };
