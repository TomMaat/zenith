require('dotenv').config();
const {
  Client, GatewayIntentBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder,
  ButtonStyle, StringSelectMenuBuilder, ModalBuilder, TextInputBuilder,
  TextInputStyle, ChannelType, PermissionFlagsBits, AttachmentBuilder,
  REST, Routes,
} = require('discord.js');
const http = require('http');
const crypto = require('crypto');

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;
const GIST_ID = process.env.GIST_ID;
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const AUTH_SECRET = process.env.AUTH_SECRET || '76f701f25b2af7801d726c117a0853f944cc0309a5fb40e4';
const LOGO = 'https://cdn.discordapp.com/attachments/1567554042039771136/1570551432594063360/logo_rifle.png?ex=6af78180&is=6af63000&hm=41f5f60378d370bcbc50b0353922b61884533ba5ff080665c59d814c503b6749&';
const PORT = process.env.PORT || 3000;
const CLIENT_SECRET = process.env.CLIENT_SECRET || '';
const PUBLIC_URL = (process.env.BOT_PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
const SITE_URL = (process.env.SITE_URL || 'https://YOUR-SITE.netlify.app').replace(/\/$/, '');
const SERVER_INVITE_URL = process.env.SERVER_INVITE_URL || '';
const VERIFY_LOG_CHANNEL_ID = process.env.VERIFY_LOG_CHANNEL_ID || '1575889219438645479';
const REQUIRED_ENV = ['DISCORD_TOKEN', 'CLIENT_ID', 'GUILD_ID', 'GIST_ID', 'GITHUB_TOKEN', 'CLIENT_SECRET', 'SITE_URL'];
const missingSetupEnv = REQUIRED_ENV.filter(function (name) { return !process.env[name]; });
if (missingSetupEnv.length) console.warn('[setup] missing env vars: ' + missingSetupEnv.join(', '));

// ============================================================================
//  License keys  -  per menu (FiveM, Rob Run)  -  HWID bound
//  Storage: the same GitHub gist the bot already uses ("keys" field).
//  Existing keys have no "menu" field and stay FiveM (kept as-is).
//  API:     POST /auth/login   { "key": "SCORPION-....", "hwid": "<hash>" }
//           GET  /auth/ping
// ============================================================================

const KEY_ADMIN_IDS = new Set([
  '1033753872927293520',
  '710623438657683486',
  '1567885438247641110',
]);

const LOADER_ANNOUNCE_CHANNEL_ID = '1568762187785314504';
const SITE_INFO_CHANNEL_ID = '1568756502808756375';

const OWNER_KEY = (process.env.OWNER_KEY || 'SCORPION-PR2K-DPCT-HHX3-UX7R').toUpperCase();
const OWNER_NAME = process.env.OWNER_NAME || 'Tom';

const KEY_PREFIX = 'SCORPION';
const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const KEY_PATTERN = /^SCORPION-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

const PLAN_MS = {
  '1 week': 7 * 24 * 60 * 60 * 1000,
  '1 month': 30.5 * 24 * 60 * 60 * 1000,
  'lifetime': null,
};

const PLAN_CHOICES = [
  { name: '1 week', value: '1 week' },
  { name: '1 month', value: '1 month' },
  { name: 'Lifetime', value: 'lifetime' },
];

const RR_PLAN_CHOICES = [
  { name: '1 month', value: '1 month' },
  { name: 'Lifetime', value: 'lifetime' },
];

const FIVEM = {
  slug: 'fivem',
  name: 'FiveM',
  plans: ['1 week', '1 month', 'lifetime'],
  exe: 'Antigravity.exe',
  file: 'download/Antigravity.exe',
};

// FiveM V2 is verwijderd.
const MENUS = {
  fivem: { slug: 'fivem', name: 'FiveM', title: 'Fivem Keys', command: 'fivemgen',
           plans: ['1 week', '1 month', 'lifetime'], choices: PLAN_CHOICES },
  rr:    { slug: 'rr',    name: 'Rob Run', title: 'Rob Run Keys', command: 'rrgen',
           plans: ['1 month', 'lifetime'], choices: RR_PLAN_CHOICES },
  retrac: { slug: 'retrac', name: 'Retrac', title: 'Retrac Keys', command: 'retracgen',
            plans: ['1 month', 'lifetime'], choices: RR_PLAN_CHOICES },
  cs2:    { slug: 'cs2',    name: 'CS2',    title: 'CS2 Keys',    command: 'cs2gen',
            plans: ['1 month', 'lifetime'], choices: RR_PLAN_CHOICES },
  prem:   { slug: 'prem',  name: 'Rob Run Premium External', title: 'Rob Run Premium External Keys', command: 'premgen',
             plans: ['1 month', 'lifetime'], choices: RR_PLAN_CHOICES },
  roblox: { slug: 'roblox', name: 'Roblox', title: 'Roblox Keys', command: 'robloxgen',
             plans: ['1 month', 'lifetime'], choices: RR_PLAN_CHOICES },
  spoofer: { slug: 'spoofer', name: 'Scorpion Spoofer', title: 'Scorpion Spoofer Keys', command: 'spoofergen',
             plans: ['1 month', 'lifetime'], choices: RR_PLAN_CHOICES },
};

function isKnownPlan(plan) {
  return Object.prototype.hasOwnProperty.call(PLAN_MS, plan);
}

function keyMenuOf(rec) {
  const m = rec && rec.menu;
  return MENUS[m] ? m : 'fivem';
}

function isRobRunProduct(name) {
  const n = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return n === 'rr' || n.indexOf('robrun') !== -1;
}

function isRetracProduct(name) {
  const n = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return n === 'retrac' || n.indexOf('pulseretrac') !== -1;
}

function isCs2Product(name) {
  const n = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return n === 'cs2' || n === 'counterstrike2' || n === 'counterstrike';
}

function hasLimitedPlans(name) {
  return isRobRunProduct(name) || isRetracProduct(name) || isCs2Product(name);
}

const KEY_EMBED_COLOR = 0x2b2b2b;
const RATE_LIMIT_MAX = 30;
const RATE_LIMIT_WINDOW = 60 * 1000;
const LAST_SEEN_THROTTLE = 60 * 1000;

// ---- key helpers -----------------------------------------------------------

function generateKey(prefix = KEY_PREFIX) {
  const groups = [];
  for (let g = 0; g < 4; g++) {
    let part = '';
    for (let i = 0; i < 4; i++) part += KEY_ALPHABET[crypto.randomInt(KEY_ALPHABET.length)];
    groups.push(part);
  }
  return prefix + '-' + groups.join('-');
}

function normalizeKey(input) {
  if (!input) return '';
  const cleaned = String(input).trim().toUpperCase().replace(/\s+/g, '');
  if (KEY_PATTERN.test(cleaned)) return cleaned;
  const bare = cleaned.replace(/-/g, '');
  const match = bare.match(/^SCORPION([A-Z0-9]{16})$/);
  if (match) {
    const rest = match[2];
    return match[1] + '-' + rest.slice(0, 4) + '-' + rest.slice(4, 8) + '-' +
      rest.slice(8, 12) + '-' + rest.slice(12, 16);
  }
  return cleaned;
}

function parseKeyDuration(input) {
  const m = String(input || '').trim().toLowerCase().match(/^(\d+)\s*(s|m|h|d|w)$/);
  if (!m) return null;
  const mult = { s: 1000, m: 60000, h: 3600000, d: 86400000, w: 604800000 };
  return parseInt(m[1], 10) * mult[m[2]];
}

function formatStamp(ms) {
  if (ms === null || ms === undefined) return 'Lifetime';
  return '<t:' + Math.floor(ms / 1000) + ':F> (<t:' + Math.floor(ms / 1000) + ':R>)';
}

function maskHwid(hwid) {
  if (!hwid) return 'not bound';
  if (hwid.length <= 16) return hwid;
  return hwid.slice(0, 12) + '...' + hwid.slice(-4);
}

function newKeyRecord(menu, plan, createdBy, note) {
  return {
    menu: menu,
    plan: plan,
    hwid: null,
    username: null,
    createdBy: createdBy,
    createdAt: Date.now(),
    activatedAt: null,
    expiresAt: null,
    pendingMs: 0,
    paused: false,
    pausedAt: null,
    banned: false,
    lastSeen: null,
    note: note || '',
  };
}

function keyStatusOf(rec) {
  if (rec.banned) return 'revoked';
  if (rec.paused) return 'paused';
  if (!rec.hwid) return 'unbound';
  if (rec.expiresAt !== null && rec.expiresAt !== undefined && Date.now() > rec.expiresAt) return 'expired';
  return 'active';
}

function sendJson(res, status, payload) {
  if (res.headersSent) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Owner-Key, X-Owner-Name, X-Loader-Version',
  });
  res.end(body);
}

function readJsonBody(req, limit) {
  limit = limit || 4096;
  return new Promise(function (resolve, reject) {
    let size = 0;
    const chunks = [];
    req.on('data', function (c) {
      size += c.length;
      if (size > limit) { reject(new Error('payload_too_large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', function () {
      if (!chunks.length) { resolve({}); return; }
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch (e) { reject(new Error('invalid_json')); }
    });
    req.on('error', reject);
  });
}

function readRawBody(req, limit) {
  limit = limit || 64 * 1024 * 1024;
  return new Promise(function (resolve, reject) {
    let size = 0;
    const chunks = [];
    req.on('data', function (c) {
      size += c.length;
      if (size > limit) { reject(new Error('payload_too_large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', function () { resolve(Buffer.concat(chunks)); });
    req.on('error', reject);
  });
}

const publishedSlot = {
  buffer: null,
  version: null,
  build: null,
  sha256: null,
  size: 0,
  released: null,
};

function buildStamp(d) {
  const p = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
}

function bumpVersion(v) {
  const parts = String(v || '1.0.0').split('.');
  while (parts.length < 3) parts.push('0');
  const last = parseInt(parts[2], 10);
  parts[2] = String(isNaN(last) ? 1 : last + 1);
  return parts.slice(0, 3).join('.');
}

const rateBuckets = new Map();
function isRateLimited(ip) {
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.reset) {
    rateBuckets.set(ip, { count: 1, reset: now + RATE_LIMIT_WINDOW });
    return false;
  }
  bucket.count += 1;
  return bucket.count > RATE_LIMIT_MAX;
}

function clientIp(req) {
  const fwd = req.headers && req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length) return fwd.split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

// ---- key system ------------------------------------------------------------

function createKeySystem(opts) {
  const readGist = opts.readGist;
  const writeGist = opts.writeGist;

  function signAuth(key, hwid, expiresAt) {
    const token = (expiresAt === null || expiresAt === undefined) ? 'null' : String(expiresAt);
    return crypto.createHmac('sha256', AUTH_SECRET)
      .update(key + '|' + hwid + '|' + token)
      .digest('hex');
  }

  function signWeb(key, expiresAt) {
    const token = (expiresAt === null || expiresAt === undefined) ? 'null' : String(expiresAt);
    return crypto.createHmac('sha256', AUTH_SECRET)
      .update(key + '|web|' + token)
      .digest('hex');
  }

  let lock = Promise.resolve();

  function mutate(mutator) {
    const task = lock.then(async function () {
      const data = await readGist();
      if (!data.keys || typeof data.keys !== 'object') data.keys = {};
      const out = await mutator(data.keys, data);
      const dirty = !out || out.dirty !== false;
      if (dirty) await writeGist(data);
      return out ? out.result : undefined;
    });
    lock = task.then(function () {}, function () {});
    return task;
  }

  function authLogin(key, hwid, username) {
    return mutate(function (keys) {
      const rec = keys[key];
      if (!rec) return { result: { status: 401, body: { ok: false, error: 'invalid_key' } }, dirty: false };
      if (rec.banned) return { result: { status: 403, body: { ok: false, error: 'revoked' } }, dirty: false };
      if (rec.paused) return { result: { status: 403, body: { ok: false, error: 'paused' } }, dirty: false };

      const now = Date.now();
      if (rec.expiresAt !== null && rec.expiresAt !== undefined && now > rec.expiresAt) {
        return { result: { status: 403, body: { ok: false, error: 'expired' } }, dirty: false };
      }
      if (rec.hwid && rec.hwid !== hwid) {
        return { result: { status: 409, body: { ok: false, error: 'hwid_mismatch' } }, dirty: false };
      }

      let dirty = false;
      let justActivated = false;

      if (!rec.hwid) {
        rec.hwid = hwid;
        if (!rec.activatedAt) {
          rec.activatedAt = now;
          justActivated = true;
          const dur = PLAN_MS[rec.plan];
          rec.expiresAt = (dur === null || dur === undefined)
            ? null
            : now + dur + (rec.pendingMs || 0);
          rec.pendingMs = 0;
        }
        dirty = true;
      }

      if (!rec.lastSeen || now - rec.lastSeen > LAST_SEEN_THROTTLE) {
        rec.lastSeen = now;
        dirty = true;
      }

      if (username && rec.username !== username) {
        rec.username = username;
        dirty = true;
      }

      const expiresAt = (rec.expiresAt === undefined) ? null : rec.expiresAt;

      return {
        result: {
          status: 200,
          body: {
            ok: true,
            plan: rec.plan,
            menu: rec.menu || 'fivem',
            justActivated: justActivated,
            expiresAt: expiresAt,
            activatedAt: rec.activatedAt || null,
            sig: signAuth(key, hwid, expiresAt),
          },
        },
        dirty: dirty,
      };
    });
  }

  function authCheck(key, username) {
    if (key === OWNER_KEY) {
      return Promise.resolve({
        status: 200,
        body: {
          ok: true,
          plan: 'owner',
          username: OWNER_NAME,
          expiresAt: null,
          activated: true,
          owner: true,
          sig: signWeb(key, null),
        },
      });
    }

    return mutate(function (keys) {
      const rec = keys[key];
      if (!rec) return { result: { status: 401, body: { ok: false, error: 'invalid_key' } }, dirty: false };
      if (rec.banned) return { result: { status: 403, body: { ok: false, error: 'revoked' } }, dirty: false };
      if (rec.paused) return { result: { status: 403, body: { ok: false, error: 'paused' } }, dirty: false };

      const now = Date.now();
      if (rec.expiresAt !== null && rec.expiresAt !== undefined && now > rec.expiresAt) {
        return { result: { status: 403, body: { ok: false, error: 'expired' } }, dirty: false };
      }

      const expiresAt = (rec.expiresAt === undefined) ? null : rec.expiresAt;
      const boundName = rec.username || null;

      if (boundName && username && boundName.toLowerCase() !== username.toLowerCase()) {
        return { result: { status: 403, body: { ok: false, error: 'name_mismatch' } }, dirty: false };
      }

      return {
        result: {
          status: 200,
          body: {
            ok: true,
            plan: rec.plan || null,
            username: boundName || username || null,
            expiresAt: expiresAt,
            activated: !!rec.hwid,
            owner: false,
            sig: signWeb(key, expiresAt),
          },
        },
        dirty: false,
      };
    });
  }

  async function handleAuthRequest(req, res, url) {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-Owner-Key, X-Owner-Name, X-Loader-Version',
        'Access-Control-Max-Age': '86400',
        'Content-Length': '0',
      });
      res.end();
      return;
    }

    if (req.method === 'GET' && (url === '/auth/ping' || url === '/health')) {
      sendJson(res, 200, { ok: true, service: 'scorpion-auth' });
      return;
    }

    if (req.method === 'POST' && url === '/auth/check') {
      if (isRateLimited(clientIp(req))) {
        sendJson(res, 429, { ok: false, error: 'rate_limited' });
        return;
      }

      let body;
      try {
        body = await readJsonBody(req);
      } catch (e) {
        sendJson(res, 400, { ok: false, error: 'bad_request' });
        return;
      }

      const key = normalizeKey(body.key);
      const username = typeof body.username === 'string'
        ? body.username.trim().slice(0, 64)
        : '';

      if (!KEY_PATTERN.test(key)) {
        sendJson(res, 400, { ok: false, error: 'invalid_key_format' });
        return;
      }

      try {
        const out = await authCheck(key, username);
        sendJson(res, out.status, out.body);
      } catch (e) {
        sendJson(res, 500, { ok: false, error: 'server_error' });
      }
      return;
    }

    if (req.method === 'POST' && (url === '/auth/login' || url === '/auth')) {
      if (isRateLimited(clientIp(req))) {
        sendJson(res, 429, { ok: false, error: 'rate_limited' });
        return;
      }

      let body;
      try {
        body = await readJsonBody(req);
      } catch (e) {
        sendJson(res, 400, { ok: false, error: 'bad_request' });
        return;
      }

      const key = normalizeKey(body.key);
      const hwid = typeof body.hwid === 'string' ? body.hwid.trim() : '';
      const username = typeof body.username === 'string'
        ? body.username.trim().slice(0, 64)
        : '';

      if (!KEY_PATTERN.test(key)) {
        sendJson(res, 400, { ok: false, error: 'invalid_key_format' });
        return;
      }
      if (!/^[A-Za-z0-9_-]{16,128}$/.test(hwid)) {
        sendJson(res, 400, { ok: false, error: 'invalid_hwid' });
        return;
      }

      try {
        const out = await authLogin(key, hwid, username);
        if (out.status === 409) {
          logFivemEvent('⚠️ Tried to share - HWID mismatch', [
            { name: 'Key', value: '`' + key + '`', inline: false },
            { name: 'User', value: username ? String(username).slice(0, 64) : '—', inline: true },
            { name: 'New HWID', value: '`' + maskHwid(hwid) + '`', inline: false },
            { name: 'IP', value: String(clientIp(req)).slice(0, 64), inline: true },
          ]).catch(function () {});
        }
        if (out.status === 200 && (out.body.menu || 'fivem') === 'fivem' && !HIDDEN_LOG_KEYS.has(key)) {
          const body = out.body;
          const logFields = [
            { name: 'Key', value: '`' + key + '`', inline: false },
            { name: 'Plan', value: body.plan || '?', inline: true },
            { name: 'User', value: username ? String(username).slice(0, 64) : '—', inline: true },
            { name: 'HWID', value: '`' + maskHwid(hwid) + '`', inline: false },
            { name: 'Expires', value: body.expiresAt === null ? 'Lifetime' : formatStamp(body.expiresAt), inline: true },
          ];
          logFivemEvent(body.justActivated ? '🔑 FiveM key activated' : '🎮 FiveM cheat opened', logFields)
            .catch(function () {});
        }
        sendJson(res, out.status, out.body);
      } catch (e) {
        sendJson(res, 500, { ok: false, error: 'server_error' });
      }
      return;
    }

    if (req.method === 'POST' && url === '/admin/upload') {
      const key = normalizeKey(req.headers['x-owner-key'] || '');
      const name = String(req.headers['x-owner-name'] || '').trim();
      if (key !== OWNER_KEY || name.toLowerCase() !== OWNER_NAME.toLowerCase()) {
        sendJson(res, 403, { ok: false, error: 'not_owner' });
        return;
      }

      let buf;
      try {
        buf = await readRawBody(req, 64 * 1024 * 1024);
      } catch (e) {
        sendJson(res, 413, { ok: false, error: 'payload_too_large' });
        return;
      }

      if (!buf || buf.length < 1024) {
        sendJson(res, 400, { ok: false, error: 'empty_file' });
        return;
      }
      if (!(buf[0] === 0x4D && buf[1] === 0x5A)) {
        sendJson(res, 400, { ok: false, error: 'not_an_exe' });
        return;
      }

      const now = new Date();
      const version = String(req.headers['x-loader-version'] || '')
        .trim().replace(/^v/i, '').slice(0, 24) || bumpVersion(publishedSlot.version);

      publishedSlot.buffer = buf;
      publishedSlot.version = version;
      publishedSlot.build = buildStamp(now);
      publishedSlot.sha256 = crypto.createHash('sha256').update(buf).digest('hex');
      publishedSlot.size = buf.length;
      publishedSlot.released = now.toISOString();

      sendJson(res, 200, {
        ok: true,
        version: publishedSlot.version,
        build: publishedSlot.build,
        size: publishedSlot.size,
        sha256: publishedSlot.sha256,
        released: publishedSlot.released,
      });
      return;
    }

    if (req.method === 'GET' && url === '/catalog.json') {
      sendJson(res, 200, {
        ok: true,
        plans: PLAN_CHOICES.map(function (c) { return c.value; }),
        products: [{
          slug: FIVEM.slug,
          name: FIVEM.name,
          plans: FIVEM.plans.slice(),
          exe: FIVEM.exe,
          file: FIVEM.file,
          published: publishedSlot.buffer ? {
            version: publishedSlot.version,
            build: publishedSlot.build,
            size: publishedSlot.size,
            sha256: publishedSlot.sha256,
            released: publishedSlot.released,
            url: '/download/latest',
          } : null,
        }],
      });
      return;
    }

    if (req.method === 'GET' && url === '/latest.json') {
      if (!publishedSlot.buffer) {
        sendJson(res, 404, { ok: false, error: 'no_build' });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        version: publishedSlot.version,
        build: publishedSlot.build,
        file: '/download/latest',
        size: publishedSlot.size,
        sha256: publishedSlot.sha256,
        released: publishedSlot.released,
      });
      return;
    }

    if (req.method === 'GET' && (url === '/download/latest' || url === '/download/fivem')) {
      if (!publishedSlot.buffer) {
        sendJson(res, 404, { ok: false, error: 'no_build' });
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': publishedSlot.buffer.length,
        'Content-Disposition': 'attachment; filename="' + FIVEM.exe + '"',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(publishedSlot.buffer);
      return;
    }

    sendJson(res, 404, { ok: false, error: 'not_found' });
  }

  function handleHttp(req, res) {
    const url = (req.url || '/').split('?')[0];
    const isAuth = url === '/auth/login' || url === '/auth' || url === '/auth/check' ||
      url === '/auth/ping' || url === '/health' ||
      url === '/admin/upload' || url === '/catalog.json' ||
      url === '/latest.json' || url === '/download/latest' || url === '/download/fivem';
    if (!isAuth) return false;
    handleAuthRequest(req, res, url).catch(function () {
      sendJson(res, 500, { ok: false, error: 'server_error' });
    });
    return true;
  }

  const commands = [
    {
      name: 'fivemgen',
      description: 'Generate FiveM license keys',
      options: [
        { name: 'plan', description: 'Plan for the keys', type: 3, required: true, choices: PLAN_CHOICES },
        { name: 'amount', description: 'How many keys (1-25)', type: 4, required: false, min_value: 1, max_value: 25 },
        { name: 'note', description: 'Optional note', type: 3, required: false },
      ],
    },
    {
      name: 'rrgen',
      description: 'Generate Rob Run license keys',
      options: [
        { name: 'plan', description: 'Plan for the keys', type: 3, required: true, choices: RR_PLAN_CHOICES },
        { name: 'amount', description: 'How many keys (1-25)', type: 4, required: false, min_value: 1, max_value: 25 },
        { name: 'note', description: 'Optional note', type: 3, required: false },
      ],
    },
    {
      name: 'retracgen',
      description: 'Generate Retrac license keys',
      options: [
        { name: 'plan', description: 'Plan for the keys', type: 3, required: true, choices: RR_PLAN_CHOICES },
        { name: 'amount', description: 'How many keys (1-25)', type: 4, required: false, min_value: 1, max_value: 25 },
        { name: 'note', description: 'Optional note', type: 3, required: false },
      ],
    },
    {
      name: 'cs2gen',
      description: 'Generate CS2 license keys',
      options: [
        { name: 'plan', description: 'Plan for the keys', type: 3, required: true, choices: RR_PLAN_CHOICES },
        { name: 'amount', description: 'How many keys (1-25)', type: 4, required: false, min_value: 1, max_value: 25 },
        { name: 'note', description: 'Optional note', type: 3, required: false },
      ],
    },
    {
      name: 'premgen',
      description: 'Generate Rob Run Premium External license keys',
      options: [
        { name: 'plan', description: 'Plan for the keys', type: 3, required: true, choices: RR_PLAN_CHOICES },
        { name: 'amount', description: 'How many keys (1-25)', type: 4, required: false, min_value: 1, max_value: 25 },
        { name: 'note', description: 'Optional note', type: 3, required: false },
      ],
    },
    {
      name: 'robloxgen',
      description: 'Generate Roblox license keys',
      options: [
        { name: 'plan', description: 'Plan for the keys', type: 3, required: true, choices: RR_PLAN_CHOICES },
        { name: 'amount', description: 'How many keys (1-25)', type: 4, required: false, min_value: 1, max_value: 25 },
        { name: 'note', description: 'Optional note', type: 3, required: false },
      ],
    },
    {
      name: 'spoofergen',
      description: 'Generate Scorpion Spoofer license keys',
      options: [
        { name: 'plan', description: 'Plan for the keys', type: 3, required: true, choices: RR_PLAN_CHOICES },
        { name: 'amount', description: 'How many keys (1-25)', type: 4, required: false, min_value: 1, max_value: 25 },
        { name: 'note', description: 'Optional note', type: 3, required: false },
      ],
    },
    {
      name: 'keyinfo',
      description: 'Show info about a license key',
      options: [{ name: 'key', description: 'License key', type: 3, required: true }],
    },
    {
      name: 'keyreset',
      description: 'Unbind the HWID of a key so it can be used on another PC',
      options: [{ name: 'key', description: 'License key', type: 3, required: true }],
    },
    {
      name: 'keyrevoke',
      description: 'Revoke a license key',
      options: [
        { name: 'key', description: 'License key', type: 3, required: true },
        { name: 'reason', description: 'Reason', type: 3, required: false },
      ],
    },
    {
      name: 'keylist',
      description: 'List license keys',
      options: [
        { name: 'plan', description: 'Filter by plan', type: 3, required: false, choices: PLAN_CHOICES },
      ],
    },
    {
      name: 'pause',
      description: 'Pause or resume the countdown of a key',
      options: [{ name: 'key', description: 'License key', type: 3, required: true }],
    },
    {
      name: 'extend',
      description: 'Add time to a key (e.g. 7d, 12h)',
      options: [
        { name: 'key', description: 'License key', type: 3, required: true },
        { name: 'duration', description: 'Amount of time, e.g. 7d / 12h / 30m', type: 3, required: true },
      ],
    },
    {
      name: 'shorten',
      description: 'Remove time from a key (e.g. 7d, 12h)',
      options: [
        { name: 'key', description: 'License key', type: 3, required: true },
        { name: 'duration', description: 'Amount of time, e.g. 7d / 12h / 30m', type: 3, required: true },
      ],
    },
    {
      name: 'newloader',
      description: 'Post the "new loader available" announcement (owner only)',
      options: [
        { name: 'version', description: 'Version you just uploaded, e.g. 1.0.1', type: 3, required: false },
        { name: 'ping', description: 'Ping @here with the announcement', type: 5, required: false },
      ],
    },
  ];

  function keyEmbed(title, fields) {
    return new EmbedBuilder().setTitle(title).setColor(KEY_EMBED_COLOR).addFields(fields);
  }

  async function cmdGen(i, menuSlug) {
    const menu = MENUS[menuSlug];
    const plan = i.options.getString('plan');
    const amount = i.options.getInteger('amount') || 1;
    const note = i.options.getString('note') || '';

    if (!isKnownPlan(plan) || menu.plans.indexOf(plan) === -1) {
      await i.reply({ content: 'Unknown plan for ' + menu.name + '. Use: ' + menu.plans.join(', ') + '.', ephemeral: true });
      return;
    }

    await i.deferReply({ ephemeral: true });

    const created = await mutate(function (keys) {
      const list = [];
      for (let n = 0; n < amount; n++) {
        let key = generateKey(menu.prefix || KEY_PREFIX);
        while (keys[key]) key = generateKey(menu.prefix || KEY_PREFIX);
        keys[key] = newKeyRecord(menu.slug, plan, i.user.id, note);
        list.push(key);
      }
      return { result: list, dirty: true };
    });

    await i.editReply({
      embeds: [keyEmbed('🔑 ' + menu.name + ' keys generated', [
        { name: 'Menu', value: menu.name, inline: true },
        { name: 'Plan', value: plan, inline: true },
        { name: 'Amount', value: String(created.length), inline: true },
        { name: 'Keys', value: '```\n' + created.join('\n') + '\n```', inline: false },
      ]).setFooter({ text: 'Scorpion' }).setTimestamp()],
    });
  }

  async function cmdKeyinfo(i) {
    const key = normalizeKey(i.options.getString('key'));
    await i.deferReply({ ephemeral: true });

    const data = await readGist();
    const rec = data.keys ? data.keys[key] : null;
    if (!rec) {
      await i.editReply({ content: '⚠️ Unknown key.' });
      return;
    }

    await i.editReply({
      embeds: [keyEmbed('🔑 ' + key, [
        { name: 'Status', value: keyStatusOf(rec), inline: true },
        { name: 'Menu', value: MENUS[keyMenuOf(rec)].name, inline: true },
        { name: 'Plan', value: rec.plan || '?', inline: true },
        { name: 'Username', value: rec.username || '-', inline: true },
        { name: 'HWID', value: '`' + maskHwid(rec.hwid) + '`', inline: false },
        { name: 'HWID resets', value: String(rec.hwidResets || 0), inline: true },
        { name: 'Last HWID reset', value: rec.lastHwidResetAt ? formatStamp(rec.lastHwidResetAt) : 'never', inline: true },
        { name: 'Created', value: formatStamp(rec.createdAt), inline: true },
        { name: 'Activated', value: rec.activatedAt ? formatStamp(rec.activatedAt) : 'not activated', inline: true },
        { name: 'Expires', value: rec.activatedAt ? formatStamp(rec.expiresAt) : 'starts on activation', inline: true },
        { name: 'Last seen', value: rec.lastSeen ? formatStamp(rec.lastSeen) : 'never', inline: true },
        { name: 'Note', value: rec.note || '-', inline: true },
      ]).setFooter({ text: 'Scorpion' }).setTimestamp()],
    });
  }

  async function cmdKeyreset(i) {
    const key = normalizeKey(i.options.getString('key'));
    await i.deferReply({ ephemeral: true });

    const out = await mutate(function (keys) {
      const rec = keys[key];
      if (!rec) return { result: null, dirty: false };
      rec.hwid = null;
      rec.lastSeen = null;
      rec.hwidResets = (rec.hwidResets || 0) + 1;
      rec.lastHwidResetAt = Date.now();
      return { result: rec, dirty: true };
    });

    if (!out) {
      await i.editReply({ content: '⚠️ Unknown key.' });
      return;
    }
    await i.editReply({
      content: '✅ HWID unbound for `' + key + '`. The next login binds the new PC. Expiry is unchanged.',
    });

    try {
      const tickets = await getTickets();
      const ticket = tickets[i.channelId];
      if (ticket && ticket.categorie === 'hwidreset') {
        const list = (await readGist()).hwidResetRequests || [];
        const entry = list.slice().reverse().find(function (e) { return e.key === key && e.status === 'open'; });
        if (entry) {
          entry.status = 'done';
          entry.doneBy = i.user.id;
          entry.doneAt = Date.now();
          await saveHwidResetRequests(list);
        }
        await i.channel.send({ content: `✅ HWID reset uitgevoerd door <@${i.user.id}> voor \`${key}\`.` }).catch(function () {});
      }
    } catch (e) { console.error('HWID reset ticket update:', e.message); }
  }

  async function cmdKeyrevoke(i) {
    const key = normalizeKey(i.options.getString('key'));
    const reason = i.options.getString('reason') || '';
    await i.deferReply({ ephemeral: true });

    const out = await mutate(function (keys) {
      const rec = keys[key];
      if (!rec) return { result: null, dirty: false };
      rec.banned = true;
      rec.revokedAt = Date.now();
      if (reason) rec.revokeReason = reason;
      return { result: rec, dirty: true };
    });

    if (!out) {
      await i.editReply({ content: '⚠️ Unknown key.' });
      return;
    }
    await i.editReply({ content: '🚫 Key `' + key + '` revoked.' + (reason ? ' Reason: ' + reason : '') });
  }

  async function cmdKeylist(i, scope = null) {
    const planFilter = i.options.getString('plan');
    await i.deferReply({ ephemeral: true });

    const data = await readGist();
    const all = data.keys || {};

    const entries = Object.entries(all)
      .filter(function (e) { return !planFilter || (e[1].plan === planFilter); })
      .filter(function (e) { return !scope || keyMenuOf(e[1]) === scope; })
      .sort(function (a, b) { return (b[1].createdAt || 0) - (a[1].createdAt || 0); });

    if (!entries.length) {
      await i.editReply({ content: 'No keys found.' });
      return;
    }

    const shown = entries.slice(0, 30).map(function (e) {
      const rec = e[1];
      return '`' + e[0] + '` — ' + keyStatusOf(rec) + ' — ' + (rec.plan || '?') +
        (rec.hwid ? ' — ' + maskHwid(rec.hwid) : '');
    }).join('\n');

    await i.editReply({
      embeds: [keyEmbed('🔑 Keys (' + entries.length + ')', [
        { name: 'Showing', value: String(Math.min(30, entries.length)), inline: true },
        { name: 'Total', value: String(entries.length), inline: true },
        { name: 'List', value: shown.slice(0, 3900), inline: false },
      ]).setFooter({ text: 'Scorpion' }).setTimestamp()],
    });
  }

  async function cmdPause(i) {
    const key = normalizeKey(i.options.getString('key'));
    await i.deferReply({ ephemeral: true });

    const out = await mutate(function (keys) {
      const rec = keys[key];
      if (!rec) return { result: null, dirty: false };
      const now = Date.now();

      if (!rec.paused) {
        rec.paused = true;
        rec.pausedAt = now;
        return { result: { paused: true, rec: rec }, dirty: true };
      }

      const frozen = now - (rec.pausedAt || now);
      if (rec.expiresAt !== null && rec.expiresAt !== undefined) rec.expiresAt += frozen;
      rec.paused = false;
      rec.pausedAt = null;
      return { result: { paused: false, rec: rec, frozen: frozen }, dirty: true };
    });

    if (!out) {
      await i.editReply({ content: '⚠️ Unknown key.' });
      return;
    }

    if (out.paused) {
      await i.editReply({ content: '⏸️ Key `' + key + '` paused. Countdown is frozen until you run `/pause` again.' });
    } else {
      const mins = Math.round(out.frozen / 60000);
      await i.editReply({ content: '▶️ Key `' + key + '` resumed (+' + mins + ' min added back).' });
    }
  }

  async function changeKeyTime(i, sign) {
    const key = normalizeKey(i.options.getString('key'));
    const raw = i.options.getString('duration');
    const ms = parseKeyDuration(raw);

    await i.deferReply({ ephemeral: true });

    if (!ms) {
      await i.editReply({ content: '⚠️ Invalid duration. Use e.g. `7d`, `12h`, `30m`.' });
      return;
    }

    const out = await mutate(function (keys) {
      const rec = keys[key];
      if (!rec) return { result: { error: 'unknown' }, dirty: false };
      if (rec.banned) return { result: { error: 'revoked' }, dirty: false };

      const delta = sign * ms;

      if (!rec.activatedAt) {
        const planMs = PLAN_MS[rec.plan];
        let pending = (rec.pendingMs || 0) + delta;
        if (planMs !== null && planMs !== undefined) {
          const floor = -planMs;
          if (pending < floor) pending = floor;
        }
        rec.pendingMs = pending;
        return { result: { mode: 'pending', rec: rec }, dirty: true };
      }

      if (rec.expiresAt === null || rec.expiresAt === undefined) {
        return { result: { error: 'lifetime' }, dirty: false };
      }

      rec.expiresAt += delta;
      const now = Date.now();
      if (rec.expiresAt < now) rec.expiresAt = now;
      return { result: { mode: 'active', rec: rec }, dirty: true };
    });

    if (!out || out.error === 'unknown') {
      await i.editReply({ content: '⚠️ Unknown key.' });
      return;
    }
    if (out.error === 'revoked') {
      await i.editReply({ content: '⚠️ That key is revoked.' });
      return;
    }
    if (out.error === 'lifetime') {
      await i.editReply({ content: '⚠️ Lifetime keys have no expiry to change.' });
      return;
    }

    const arrow = sign > 0 ? '➕' : '➖';
    if (out.mode === 'pending') {
      await i.editReply({
        content: arrow + ' `' + key + '` is not activated yet. Pending adjustment: ' +
          Math.round((out.rec.pendingMs || 0) / 60000) + ' min (applied at activation).',
      });
    } else {
      await i.editReply({
        content: arrow + ' `' + key + '` updated. New expiry: ' + formatStamp(out.rec.expiresAt),
      });
    }
  }

  async function cmdNewLoader(i) {
    const version = (i.options.getString('version') || '').trim().replace(/^v/i, '').slice(0, 24);
    const ping = i.options.getBoolean('ping') === true;

    const channel = await i.client.channels.fetch(LOADER_ANNOUNCE_CHANNEL_ID).catch(function () { return null; });
    if (!channel || !channel.isTextBased()) {
      await i.reply({ content: '❌ I cannot post in <#' + LOADER_ANNOUNCE_CHANNEL_ID + '>.', ephemeral: true });
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle('New Loader Available')
      .setColor(KEY_EMBED_COLOR)
      .setThumbnail(LOGO)
      .setDescription(
        'A new **Scorpion** FiveM build is now live.\n\n' +
        '**Download** — the site can be found in <#' + SITE_INFO_CHANNEL_ID + '>.\n' +
        '**Access** — sign in with your name and license key.'
      )
      .addFields(
        { name: 'Product', value: FIVEM.name, inline: true },
        { name: 'Version', value: version ? '`v' + version + '`' : '`latest`', inline: true },
        { name: 'Status', value: '🟢 Live', inline: true }
      )
      .setFooter({ text: 'Scorpion', iconURL: LOGO })
      .setTimestamp();

    const payload = { embeds: [embed] };
    if (ping) payload.content = '@here';

    await channel.send(payload);
    await i.reply({ content: '✅ Announcement posted in <#' + LOADER_ANNOUNCE_CHANNEL_ID + '>.', ephemeral: true });
  }

  async function handleInteraction(i) {
    if (!i.isChatInputCommand()) return false;

    const name = i.commandName;
    const known = ['fivemgen', 'rrgen', 'retracgen', 'cs2gen', 'premgen', 'robloxgen', 'spoofergen', 'keyinfo', 'keyreset', 'keyrevoke', 'keylist', 'pause', 'extend', 'shorten', 'newloader'];
    if (known.indexOf(name) === -1) return false;

    const fullAdmin = KEY_ADMIN_IDS.has(i.user.id);
    const limitedRole = i.member && i.member.roles.cache.has(SPOOFER_SUPPORT_ROLE_ID);
    const allowedLimited = limitedRole && (name === 'keyinfo' || name === 'keyreset');
    if (!fullAdmin && !allowedLimited) {
      await i.reply({ content: '❌ You are not allowed to use this command.', ephemeral: true });
      return true;
    }

    try {
      if (name === 'fivemgen') await cmdGen(i, 'fivem');
      else if (name === 'rrgen') await cmdGen(i, 'rr');
      else if (name === 'retracgen') await cmdGen(i, 'retrac');
      else if (name === 'cs2gen') await cmdGen(i, 'cs2');
      else if (name === 'premgen') await cmdGen(i, 'prem');
      else if (name === 'robloxgen') await cmdGen(i, 'roblox');
      else if (name === 'spoofergen') await cmdGen(i, 'spoofer');
      else if (name === 'keyinfo') await cmdKeyinfo(i);
      else if (name === 'keyreset') await cmdKeyreset(i);
      else if (name === 'keyrevoke') await cmdKeyrevoke(i);
      else if (name === 'keylist') await cmdKeylist(i);
      else if (name === 'pause') await cmdPause(i);
      else if (name === 'extend') await changeKeyTime(i, 1);
      else if (name === 'shorten') await changeKeyTime(i, -1);
      else if (name === 'newloader') await cmdNewLoader(i);
    } catch (e) {
      console.error('key command ' + name + ':', e && e.message);
      try {
        if (i.deferred || i.replied) await i.editReply({ content: '❌ Error: ' + (e && e.message) });
        else await i.reply({ content: '❌ Error: ' + (e && e.message), ephemeral: true });
      } catch (_) {}
    }

    return true;
  }

  async function registerKey(key, plan, createdBy) {
    const normalized = normalizeKey(key);
    if (!KEY_PATTERN.test(normalized)) return { created: false, valid: false };

    return mutate(function (keys) {
      if (keys[normalized]) {
        return { result: { created: false, valid: true, record: keys[normalized] }, dirty: false };
      }
      keys[normalized] = newKeyRecord('fivem', plan, createdBy, 'created by /purchase');
      return { result: { created: true, valid: true, record: keys[normalized] }, dirty: true };
    });
  }

  async function resetHwidByKey(rawKey) {
    const key = normalizeKey(rawKey);
    if (!KEY_PATTERN.test(key)) return { ok: false, error: 'invalid_key_format' };
    return mutate(function (keys) {
      const rec = keys[key];
      if (!rec) return { result: { ok: false, error: 'unknown_key' }, dirty: false };
      if (rec.banned) return { result: { ok: false, error: 'revoked' }, dirty: false };
      if (!rec.hwid) return { result: { ok: false, error: 'not_bound', rec: rec }, dirty: false };
      const oldHwid = rec.hwid;
      rec.hwid = null;
      rec.lastSeen = null;
      rec.hwidResets = (rec.hwidResets || 0) + 1;
      rec.lastHwidResetAt = Date.now();
      return { result: { ok: true, rec: rec, oldHwid: oldHwid, key: key }, dirty: true };
    });
  }

  return {
    commands: commands,
    handleInteraction: handleInteraction,
    handleHttp: handleHttp,
    registerKey: registerKey,
    resetHwidByKey: resetHwidByKey,
    normalizeKey: normalizeKey,
    generateKey: generateKey,
  };
}

const keyApi = createKeySystem({ readGist, writeGist });

// ===== Colors =====
const COLOR_LIGHT_BLUE = 0x2b2b2b;
const COLOR_RED = 0x2b2b2b;
const COLOR_GOLD = 0x2b2b2b;
const COLOR_DARK = 0x2b2b2b;

// ===== Settings =====
const CUSTOMER_ROLE_ID = '1564635023787950090';
const REVIEW_CHANNEL_ID = '1568416985832890438';
const PURCHASE_ROLE_ID = '1564415128659824731';
const PURCHASE_LOG_CHANNEL_ID = '1564761373026681205';
const SUGGESTIE_CHANNEL_ID = '1568755542799945909';
const RULES_CHANNEL_ID = '1564632375336505344';
const VERIFY_ROLE_ID = '1564415134171013154';
const PRICING_CHANNEL_ID = '1568415867677712576';
const RR_PRICING_CHANNEL_ID = '1572242911733612624';
const RETRAC_PRICING_CHANNEL_ID = '1573100869396992060';
const CS2_PRICING_CHANNEL_ID = '1573858623191388170';
const SPOOFER_PRICING_CHANNEL_ID = '1574447228846870629';
const TICKET_PANEL_CHANNEL_ID = '1564415332737884233';
const TICKET_SUPPORT_ROLE_ID = '1564415128659824731';
const SPOOFER_SUPPORT_ROLE_ID = '1564419989002256516';
const TICKET_TAG_ROLE_ID = '1564638227204149258';
const TICKET_TRANSCRIPT_CHANNEL_ID = '1568756706371051531';
const LEGIT_CHANNEL_ID = '1568417066732490802';
const VOTE_LOG_CHANNEL_ID = '1555729409535774833';
const BAN_LOG_CHANNEL_ID = '1555729409535774833';
const NOT_LEGIT_TICKET_CATEGORY_ID = '1568757119774097559';
const PAYMENT_METHODS_CHANNEL_ID = '1568415315690258493';
const PRODUCT_PANEL_CHANNEL_ID = '1568762246270681129';
const KEY_OVERVIEW_CHANNEL_ID = '1570948087671820310';

// FiveM open logs gaan nu naar deze webhook in plaats van kanaal 1579603150921277572.
const FIVEM_LOG_WEBHOOK_URL = process.env.FIVEM_LOG_WEBHOOK_URL || 'https://discord.com/api/webhooks/1567855671477800990/VO87h0JCyZLO5l3igeAFBdRwQG7e7AkxNYh-wIzQww9MaRRqqwzdoGiJrnGiaJ-oQfl9';

const HIDDEN_LOG_KEYS = new Set([
  'SCORPION-PR2K-DPCT-HHX3-UX7R',
  'SCORPION-ZMGV-GUX6-H7AV-9JXB',
  'SCORPION-AGD8-Q7PN-4DS8-34LA',
]);
const WELCOME_CHANNEL_ID = '1565405396527489134';
const STATUS_INTERVAL = 8000;

const HWID_RESET_LOG_CHANNEL_ID = process.env.HWID_RESET_LOG_CHANNEL_ID || '1568756706371051531';
const HWID_RESET_CATEGORY_ID = '1570957934559502386';

// ===== Payment Methods =====
const PAYMENT_METHODS = {
  ideal:  { name: 'iDeal',        emoji: '<:ideal:1564724669129560174>' },
  tikkie: { name: 'Tikkie',       emoji: '<:tikkie:1564724092244983958>' },
  paypal: { name: 'PayPal',       emoji: '<:paypal:1564726369219510354>' },
  crypto: { name: 'Crypto (LTC)', emoji: '<:ltc:1564724536979759124>' },
  bank:   { name: 'Bank Transfer', emoji: '<:bank:1564724257164886078>' },
};

const TICKET_CATEGORIES = {
  support: { name: 'Support', prefix: 'support', categoryId: '1568757364494958712', emoji: '🎫', color: COLOR_LIGHT_BLUE },
  purchase: { name: 'Purchase', prefix: 'purchase', categoryId: '1568757476931932202', emoji: '🛒', color: COLOR_LIGHT_BLUE },
  bug: { name: 'Bug', prefix: 'bug', categoryId: '1568757622327222313', emoji: '⚠️', color: COLOR_RED },
  notlegit: { name: 'Not Legit Proof', prefix: 'notlegit', categoryId: NOT_LEGIT_TICKET_CATEGORY_ID, emoji: '❌', color: COLOR_RED },
  hwidreset: { name: 'HWID Reset', prefix: 'hwidreset', categoryId: HWID_RESET_CATEGORY_ID, emoji: '🔄', color: COLOR_LIGHT_BLUE },
};

// ===== Rules =====
const RULES_TEXT =
  "**1. PAYMENTS**\n> • Only use the official payment methods provided by Scorpion.\n> • Double-check your order and total price before paying.\n> • Fake payment proofs and fraud are strictly prohibited.\n> • Never send payments to unofficial accounts.\n\n" +
  "**2. ORDERS**\n> • Check your order carefully before completing your purchase.\n> • Always provide accurate information.\n> • Delivery times may vary depending on the product.\n> • Open a ticket if you experience any issues with your order.\n\n" +
  "**3. REFUNDS**\n> • Submit all refund requests through a ticket.\n> • Refund requests are handled according to applicable policies and laws.\n> • All applicable consumer rights remain valid.\n\n" +
  "**4. FRAUD AND ABUSE**\n> • Scamming, fraud, and abuse are strictly prohibited.\n> • False claims regarding payments or orders are not allowed.\n\n" +
  "**5. CUSTOMER SUPPORT**\n> • Open a ticket if you need assistance.\n> • Do not spam tickets or create multiple tickets for the same issue.\n> • Remain respectful towards staff members.\n> • Never share your passwords or sensitive information.\n\n" +
  "**6. ADVERTISING**\n> • Advertising other shops without permission is prohibited.\n> • Spam and unsolicited promotional messages are not allowed.\n> • Advertising is only permitted in designated channels.\n\n" +
  "*Thank you for choosing Scorpion.*";

// ===== Website / Discord OAuth ============================================
const OAUTH_REDIRECT_URI = PUBLIC_URL ? PUBLIC_URL + '/oauth/callback' : '';
const OAUTH_PERMISSIONS = Number(
  PermissionFlagsBits.ViewChannel |
  PermissionFlagsBits.SendMessages |
  PermissionFlagsBits.EmbedLinks |
  PermissionFlagsBits.AttachFiles |
  PermissionFlagsBits.ReadMessageHistory |
  PermissionFlagsBits.AddReactions |
  PermissionFlagsBits.UseExternalEmojis |
  PermissionFlagsBits.ManageMessages |
  PermissionFlagsBits.ManageRoles |
  PermissionFlagsBits.ManageChannels |
  PermissionFlagsBits.KickMembers |
  PermissionFlagsBits.BanMembers |
  PermissionFlagsBits.CreateInstantInvite |
  PermissionFlagsBits.UseApplicationCommands
);

function signSiteToken(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update('site|' + data).digest('base64url');
  return data + '.' + sig;
}

function readSiteToken(token, kind) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2 || parts[0].length > 4096 || parts[1].length > 128) return null;
  const expected = crypto.createHmac('sha256', AUTH_SECRET).update('site|' + parts[0]).digest('base64url');
  const a = Buffer.from(parts[1]);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    if (p.kind !== kind || !Number.isFinite(p.exp) || Date.now() > p.exp) return null;
    return p;
  } catch (e) { return null; }
}

function botInviteUrl() {
  return 'https://discord.com/oauth2/authorize?client_id=' + CLIENT_ID +
    '&permissions=' + OAUTH_PERMISSIONS +
    '&scope=' + encodeURIComponent('bot applications.commands');
}

function siteRulesButton(label) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Link)
      .setURL(SITE_URL + '/#accept')
  );
}

async function discordFetch(path, options) {
  const res = await fetch('https://discord.com/api/v10' + path, options);
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (e) {}
  if (!res.ok) {
    const err = new Error('discord_api_' + res.status);
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
}

function discordAvatarUrl(userId, avatar) {
  if (!avatar || !userId) return null;
  const ext = String(avatar).startsWith('_') ? 'gif' : 'png';
  return 'https://cdn.discordapp.com/avatars/' + userId + '/' + avatar + '.' + ext + '?size=256';
}

function snowflakeCreatedAt(id) {
  try { return Number((BigInt(id) >> 22n) + 1420070400000n); }
  catch (e) { return Date.now(); }
}

function accountAgeLabel(ms) {
  const days = Math.max(0, Math.floor(ms / 86400000));
  if (days >= 365) {
    const years = Math.floor(days / 365);
    const rest = days % 365;
    return years + ' year' + (years === 1 ? '' : 's') + (rest ? ', ' + rest + ' days' : '');
  }
  if (days >= 30) {
    const months = Math.floor(days / 30);
    return months + ' month' + (months === 1 ? '' : 's') + ' (' + days + ' days)';
  }
  return days + ' day' + (days === 1 ? '' : 's');
}

async function logVerification(botClient, member, session, ip) {
  const channel = await botClient.channels.fetch(VERIFY_LOG_CHANNEL_ID).catch(() => null);
  if (!channel || typeof channel.send !== 'function') return;
  const createdAt = snowflakeCreatedAt(session.uid);
  const createdSec = Math.floor(createdAt / 1000);
  const verifiedSec = Math.floor(Date.now() / 1000);
  const avatarUrl = discordAvatarUrl(session.uid, session.avatar);
  const safeIp = String(ip || 'unknown').replace(/[`\n\r]/g, '').slice(0, 64);
  const embed = new EmbedBuilder()
    .setTitle('Verified — rules accepted')
    .setColor(0x2ecc71)
    .setThumbnail(avatarUrl || LOGO)
    .addFields(
      { name: 'Discord ID', value: '`' + session.uid + '`', inline: true },
      { name: 'IP', value: '`' + safeIp + '`', inline: true },
      { name: 'Username', value: String(session.username || 'unknown').slice(0, 64), inline: true },
      { name: 'Server name', value: String(member.displayName || session.username || 'unknown').slice(0, 64), inline: true },
      { name: 'Account created', value: '<t:' + createdSec + ':F>\n<t:' + createdSec + ':R>', inline: true },
      { name: 'Account age', value: accountAgeLabel(Date.now() - createdAt), inline: true },
      { name: 'Verified at', value: '<t:' + verifiedSec + ':F>', inline: false },
    )
    .setFooter({ text: 'Scorpion verification · ' + session.uid, iconURL: LOGO })
    .setTimestamp();
  await channel.send({ embeds: [embed] });
}

function createSiteApi(getClient) {
  const states = new Map();
  const userTokens = new Map();

  function newState(flow) {
    const nonce = crypto.randomBytes(16).toString('hex');
    const exp = Date.now() + 5 * 60 * 1000;
    states.set(nonce, { flow, exp });
    for (const [key, value] of states) if (value.exp < Date.now()) states.delete(key);
    return signSiteToken({ kind: 'state', nonce, flow, exp });
  }

  function consumeState(token) {
    const p = readSiteToken(token, 'state');
    if (!p || !p.nonce || !states.has(p.nonce)) return null;
    const entry = states.get(p.nonce);
    states.delete(p.nonce);
    if (entry.flow !== p.flow || entry.exp !== p.exp) return null;
    return p;
  }

  function redirect(res, url) {
    res.writeHead(302, {
      Location: url,
      'Cache-Control': 'no-store',
      'Content-Length': '0',
      'Access-Control-Allow-Origin': '*',
    });
    res.end();
  }

  function handleHttp(req, res) {
    const url = (req.url || '/').split('?')[0];
    const isSite = url === '/site/config' || url === '/oauth/start' ||
      url === '/oauth/callback' || url === '/rules/accept';
    if (!isSite) return false;

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
        'Content-Length': '0',
      });
      res.end();
      return true;
    }

    (async function () {
      if (req.method === 'GET' && url === '/site/config') {
        sendJson(res, 200, {
          ok: true,
          clientId: CLIENT_ID,
          siteUrl: SITE_URL,
          apiUrl: PUBLIC_URL,
          guildId: GUILD_ID || '',
          verifyRoleId: VERIFY_ROLE_ID,
          rulesChannelId: RULES_CHANNEL_ID,
          permissions: OAUTH_PERMISSIONS,
          inviteUrl: botInviteUrl(),
          serverInviteUrl: SERVER_INVITE_URL,
          startVerify: '/oauth/start?flow=verify',
          startAddBot: '/oauth/start?flow=addbot',
          missing: [
            !CLIENT_ID && 'CLIENT_ID',
            !CLIENT_SECRET && 'CLIENT_SECRET',
            !OAUTH_REDIRECT_URI && 'BOT_PUBLIC_URL',
            SITE_URL.indexOf('YOUR-SITE') !== -1 && 'SITE_URL',
          ].filter(Boolean),
          configured: Boolean(CLIENT_ID && CLIENT_SECRET && OAUTH_REDIRECT_URI),
        });
        return;
      }

      if (req.method === 'GET' && url === '/oauth/start') {
        const params = new URL(req.url, 'https://localhost').searchParams;
        const flow = params.get('flow') === 'addbot' ? 'addbot' : 'verify';
        if (!CLIENT_ID || !CLIENT_SECRET || !OAUTH_REDIRECT_URI) {
          sendJson(res, 503, { ok: false, error: 'oauth_not_configured' });
          return;
        }
        if (isRateLimited(clientIp(req))) {
          sendJson(res, 429, { ok: false, error: 'rate_limited' });
          return;
        }
        const authorize = new URL('https://discord.com/oauth2/authorize');
        authorize.searchParams.set('client_id', CLIENT_ID);
        authorize.searchParams.set('redirect_uri', OAUTH_REDIRECT_URI);
        authorize.searchParams.set('response_type', 'code');
        authorize.searchParams.set('scope', flow === 'addbot'
          ? 'bot applications.commands'
          : 'identify guilds.join');
        authorize.searchParams.set('state', newState(flow));
        if (flow === 'addbot') authorize.searchParams.set('permissions', String(OAUTH_PERMISSIONS));
        else authorize.searchParams.set('prompt', 'consent');
        redirect(res, authorize.toString());
        return;
      }

      if (req.method === 'GET' && url === '/oauth/callback') {
        const params = new URL(req.url, 'https://localhost').searchParams;
        const error = params.get('error');
        if (error) {
          redirect(res, SITE_URL + '/#oauth_error=' + encodeURIComponent(error.slice(0, 64)));
          return;
        }
        const code = params.get('code');
        const state = consumeState(params.get('state'));
        if (!code || code.length > 512 || !state) {
          redirect(res, SITE_URL + '/#oauth_error=invalid_state');
          return;
        }
        try {
          const token = await discordFetch('/oauth2/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              client_id: CLIENT_ID,
              client_secret: CLIENT_SECRET,
              grant_type: 'authorization_code',
              code,
              redirect_uri: OAUTH_REDIRECT_URI,
            }).toString(),
          });
          if (state.flow === 'addbot') {
            const guild = token && token.guild ? String(token.guild.name || '').slice(0, 100) : '';
            redirect(res, SITE_URL + '/#botadded=1' + (guild ? '&guild=' + encodeURIComponent(guild) : ''));
            return;
          }
          const user = await discordFetch('/users/@me', {
            headers: { Authorization: 'Bearer ' + token.access_token },
          });
          if (!user || !user.id) throw new Error('discord_user_missing');
          try {
            const stored = await readGist();
            stored.joinTokens = stored.joinTokens || {};
            stored.joinTokens[String(user.id)] = {
              refresh: token.refresh_token || null,
              access: token.access_token || null,
              saved: Date.now(),
            };
            await writeGist(stored);
          } catch (e) { console.error('join token store:', e.message); }
          const tokenHandle = crypto.randomBytes(16).toString('hex');
          userTokens.set(tokenHandle, { access: token.access_token, exp: Date.now() + 10 * 60 * 1000 });
          for (const [key, value] of userTokens) if (value.exp < Date.now()) userTokens.delete(key);
          const session = signSiteToken({
            kind: 'session', flow: 'verify', uid: String(user.id),
            username: String(user.username || '').slice(0, 64),
            avatar: typeof user.avatar === 'string' ? user.avatar.slice(0, 64) : null,
            tokenHandle,
            exp: Date.now() + 10 * 60 * 1000,
          });
          redirect(res, SITE_URL + '/#session=' + session);
        } catch (e) {
          console.error('oauth callback:', e.message);
          redirect(res, SITE_URL + '/#oauth_error=token_exchange_failed');
        }
        return;
      }

      if (req.method === 'POST' && url === '/rules/accept') {
        const ip = clientIp(req);
        if (isRateLimited(ip)) {
          sendJson(res, 429, { ok: false, error: 'rate_limited' });
          return;
        }
        let body;
        try { body = await readJsonBody(req, 8192); }
        catch (e) {
          sendJson(res, 400, { ok: false, error: 'bad_request' });
          return;
        }
        if (body.accepted !== true) {
          sendJson(res, 400, { ok: false, error: 'accepted_required' });
          return;
        }
        const session = readSiteToken(body.session, 'session');
        if (!session || session.flow !== 'verify' || !session.uid) {
          sendJson(res, 401, { ok: false, error: 'invalid_session' });
          return;
        }
        const client = getClient();
        let guild = client.guilds.cache.get(GUILD_ID);
        if (!guild && GUILD_ID) guild = await client.guilds.fetch(GUILD_ID).catch(() => null);
        if (!guild) {
          sendJson(res, 503, { ok: false, error: 'guild_unavailable' });
          return;
        }
        let member = await guild.members.fetch(session.uid).catch(() => null);
        if (!member && session.tokenHandle && userTokens.has(session.tokenHandle)) {
          const entry = userTokens.get(session.tokenHandle);
          if (Date.now() < entry.exp) {
            try {
              await discordFetch('/guilds/' + GUILD_ID + '/members/' + session.uid, {
                method: 'PUT',
                headers: { Authorization: 'Bot ' + TOKEN, 'Content-Type': 'application/json' },
                body: JSON.stringify({ access_token: entry.access }),
              });
            } catch (e) { console.error('guilds.join:', e.message); }
            member = await guild.members.fetch(session.uid).catch(() => null);
          }
        }
        if (session.tokenHandle) userTokens.delete(session.tokenHandle);
        if (!member) {
          sendJson(res, 403, {
            ok: false, error: 'not_in_guild',
            serverInviteUrl: SERVER_INVITE_URL,
          });
          return;
        }
        const already = member.roles.cache.has(VERIFY_ROLE_ID);
        if (!already) {
          try {
            await member.roles.add(VERIFY_ROLE_ID, 'Accepted rules via website');
          } catch (e) {
            console.error('rules role assign:', e.message);
            sendJson(res, 500, { ok: false, error: 'role_assign_failed' });
            return;
          }
          setTimeout(() => { updateRulesMessage().catch(() => {}); }, 1200);
          try { await logVerification(client, member, session, ip); }
          catch (e) { console.error('verify log:', e.message); }
        }
        sendJson(res, 200, {
          ok: true, already,
          userId: session.uid,
          username: session.username,
          roleId: VERIFY_ROLE_ID,
        });
        return;
      }

      sendJson(res, 404, { ok: false, error: 'not_found' });
    })().catch((e) => {
      console.error('site api:', e.message);
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: 'server_error' });
    });
    return true;
  }

  return { handleHttp };
}

// ===== FiveM cheat log (webhook) =====
async function logFivemEvent(title, fields) {
  try {
    const embed = new EmbedBuilder()
      .setTitle(title)
      .setColor(COLOR_LIGHT_BLUE)
      .setThumbnail(LOGO)
      .addFields(fields)
      .setFooter({ text: 'Scorpion', iconURL: LOGO })
      .setTimestamp();

    const res = await fetch(FIVEM_LOG_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ embeds: [embed.toJSON()] }),
    });
    if (!res.ok) console.error('fivem webhook:', res.status);
  } catch (e) { console.error('fivem log:', e && e.message); }
}

let loginState = { status: 'starting', error: null };
let gatewayCheck = { status: 'pending' };
let tokenCheck = { status: 'pending' };
fetch('https://discord.com/api/v10/users/@me', {
  headers: { Authorization: 'Bot ' + TOKEN },
}).then(function (r) {
  return r.text().then(function (t) {
    let j = null;
    try { j = JSON.parse(t); } catch (e) {}
    tokenCheck = { status: r.status === 200 ? 'valid' : 'invalid', http: r.status,
                   id: j && j.id ? j.id : null, username: j && j.username ? j.username : null };
  });
}).catch(function (e) { tokenCheck = { status: 'error', error: e && e.message ? e.message : String(e) }; });
fetch('https://discord.com/api/v10/gateway')
  .then(function (r) { return r.text().then(function (t) { gatewayCheck = { status: 'ok', http: r.status, body: t.slice(0, 160) }; }); })
  .catch(function (e) { gatewayCheck = { status: 'error', error: e && e.message ? e.message : String(e) }; });
setTimeout(function () {
  if (!client.readyAt && loginState.status === 'starting') loginState.status = 'no READY after 30s';
}, 30000);

// ===== HTTP =====
const siteApi = createSiteApi(() => client);
http.createServer((req, res) => {
  const path = (req.url || '/').split('?')[0];
  if (path === '/botstatus') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({
      ready: Boolean(client.readyAt),
      tag: client.user ? client.user.tag : null,
      guilds: client.guilds.cache.size,
      login: loginState,
      gateway: gatewayCheck,
      tokenCheck: tokenCheck,
      tokenLength: TOKEN ? TOKEN.length : 0,
      uptimeSeconds: Math.floor(process.uptime()),
      tokenSet: Boolean(TOKEN),
    }));
    return;
  }
  if (keyApi.handleHttp(req, res)) return;
  if (siteApi.handleHttp(req, res)) return;
  res.writeHead(200);
  res.end('ok');
}).listen(PORT);
const SELF_URL = process.env.RENDER_EXTERNAL_URL;
if (SELF_URL) setInterval(() => fetch(SELF_URL).catch(() => {}), 12 * 60 * 1000);

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
  presence: { status: 'online', activities: [{ name: 'Scorpion', type: 3 }] },
});
client.on('error', function (e) { loginState.error = e && e.message ? e.message : String(e); });
client.on('shardError', function (e) { loginState.error = 'shard: ' + (e && e.message ? e.message : String(e)); });
client.on('shardDisconnected', function (e) { loginState.error = 'disconnected: ' + (e && e.message ? e.message : String(e)); });
const pendingPurchases = new Map();

// ===== Plans =====
const PLANS = {
  '1 week': 8.5 * 24 * 60 * 60 * 1000,
  '1 month': 30.5 * 24 * 60 * 60 * 1000,
  'lifetime': null,
};
const planDurationMs = (plan) => PLANS[plan];

function formatDuration(ms) {
  if (ms === null) return 'Lifetime';
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  if (days > 0 && hours > 0) return `${days}d ${hours}h`;
  if (days > 0) return `${days}d`;
  return `${hours}h`;
}
function formatRemaining(endTime) {
  if (endTime === null) return 'Lifetime';
  const left = endTime - Date.now();
  if (left <= 0) return 'Expired';
  const days = Math.floor(left / 86400000);
  const hours = Math.floor((left % 86400000) / 3600000);
  const minutes = Math.floor((left % 3600000) / 60000);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}
function parseDuration(input) {
  const m = String(input).trim().toLowerCase().match(/^(\d+)\s*(s|m|h|d|w)$/);
  if (!m) return null;
  const mult = { s: 1000, m: 60000, h: 3600000, d: 86400000, w: 604800000 };
  return parseInt(m[1]) * mult[m[2]];
}
function formatShortDuration(ms) {
  if (ms >= 604800000) return `${Math.round(ms / 604800000)}w`;
  if (ms >= 86400000) return `${Math.round(ms / 86400000)}d`;
  if (ms >= 3600000) return `${Math.round(ms / 3600000)}h`;
  if (ms >= 60000) return `${Math.round(ms / 60000)}m`;
  return `${Math.round(ms / 1000)}s`;
}
function emojiToId(emojiStr) {
  const match = emojiStr.match(/:(\d+)>/);
  return match ? match[1] : null;
}

// ===== Commands =====
const commands = [
  {
    name: 'purchase',
    description: 'Assign a product role + customer role to a user with a license key',
    options: [
      { name: 'user', description: 'The user', type: 6, required: true },
      { name: 'product', description: 'Select the product', type: 3, required: true, autocomplete: true },
      {
        name: 'plan', description: 'Which plan', type: 3, required: true,
        choices: [
          { name: '1 week', value: '1 week' },
          { name: '1 month', value: '1 month' },
          { name: 'Lifetime', value: 'lifetime' },
        ],
      },
      { name: 'key', description: 'The key/license for the customer', type: 3, required: true },
    ],
  },
  { name: 'delivered', description: 'Mark this purchase ticket as delivered and ask the customer for a review' },
  {
    name: 'removelicense',
    description: 'Remove the active license of a user',
    options: [
      { name: 'user', description: 'The user', type: 6, required: true },
      { name: 'product', description: 'Product (empty = all)', type: 3, required: false, autocomplete: true },
    ],
  },
  { name: 'suggestie', description: 'Submit a suggestion', options: [{ name: 'tekst', description: 'Your suggestion', type: 3, required: true }] },
  { name: 'refresh', description: 'Repost the overview' },
  { name: 'pulleveryone', description: 'Add everyone verified with the bot to this server' },
  {
    name: 'namechange',
    description: 'Change the name saved on your license key',
    options: [
      { name: 'key', description: 'Your license key', type: 3, required: true },
      { name: 'name', description: 'New name', type: 3, required: true },
    ],
  },
  { name: 'removekruis', description: 'Remove ❌ votes', options: [{ name: 'aantal', description: 'How many?', type: 4, required: true, min_value: 1 }] },
  {
    name: 'giveaway', description: 'Start a giveaway',
    options: [
      { name: 'winners', description: 'Number of winners', type: 4, required: true, min_value: 1, max_value: 50 },
      { name: 'item', description: 'Prize', type: 3, required: true },
      { name: 'time', description: 'Duration (30s, 5m, 1h, 1d, 1w)', type: 3, required: true },
    ],
  },
  { name: 'reroll', description: 'Reroll last giveaway', options: [{ name: 'winners', description: 'New winners count', type: 4, required: true, min_value: 1, max_value: 50 }] },
  { name: 'clear', description: 'Delete messages', options: [{ name: 'amount', description: 'Amount (1-100)', type: 4, required: true, min_value: 1, max_value: 100 }] },
  {
    name: 'ban', description: 'Ban a user',
    options: [
      { name: 'user', description: 'User', type: 6, required: true },
      { name: 'duration', description: 'Duration (1h, 1d, 1w) — empty = permanent', type: 3, required: false },
      { name: 'reason', description: 'Reason', type: 3, required: false },
    ],
  },
  {
    name: 'unban', description: 'Unban a user',
    options: [
      { name: 'user_id', description: 'User ID', type: 3, required: true },
      { name: 'reason', description: 'Reason', type: 3, required: false },
    ],
  },
  { name: 'add', description: 'Add user to ticket', options: [{ name: 'user', description: 'User', type: 6, required: true }] },
  { name: 'remove', description: 'Remove user from ticket', options: [{ name: 'user', description: 'User', type: 6, required: true }] },
  { name: 'close', description: 'Close this ticket' },
  { name: 'rename', description: 'Rename this ticket', options: [{ name: 'name', description: 'New name', type: 3, required: true }] },
  {
    name: 'addeveryone',
    description: 'Add all authorized members to this server (owners only)',
    options: [
      { name: 'server', description: 'Target server ID (empty = this server)', type: 3, required: false },
    ],
  },
  ...keyApi.commands,
];

process.on('unhandledRejection', function (reason) {
  const code = reason && (reason.code || (reason.rawError && reason.rawError.code));
  if (code === 10062 || code === 40060) return;
  console.error('unhandledRejection:', reason && reason.message ? reason.message : reason);
});
client.on('error', function (e) { console.error('client error:', e && e.message); });

const rest = new REST({ version: '10' }).setToken(TOKEN);
(async () => {
  try {
    await rest.put(Routes.applicationCommands(CLIENT_ID), { body: [] });
    const registered = await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });

    const byName = {};
    for (const c of registered || []) if (c && c.name) byName[c.name] = c.id;
    const owners = Array.from(KEY_ADMIN_IDS);
    const permissions = [];
    if (byName.premgen) {
      permissions.push({
        id: byName.premgen,
        permissions: owners.map(function (uid) {
          return { id: uid, type: 1, permission: true };
        }),
      });
    }
    if (byName.robloxgen) {
      permissions.push({
        id: byName.robloxgen,
        permissions: owners.map(function (uid) {
          return { id: uid, type: 1, permission: true };
        }),
      });
    }
    if (byName.spoofergen) {
      permissions.push({
        id: byName.spoofergen,
        permissions: owners.map(function (uid) {
          return { id: uid, type: 1, permission: true };
        }),
      });
    }
    if (byName.addeveryone) {
      permissions.push({
        id: byName.addeveryone,
        permissions: owners.map(function (uid) {
          return { id: uid, type: 1, permission: true };
        }),
      });
    }
    for (const entry of permissions) {
      try {
        const route = `/applications/${CLIENT_ID}/guilds/${GUILD_ID}/commands/${entry.id}/permissions`;
        await rest.put(route, { body: { permissions: entry.permissions } });
      } catch (e) { console.error('command permissions ' + entry.id + ':', e.message); }
    }
    console.log('Commands loaded');
  } catch (e) { console.error(e); }
})();

// ===== Gist =====
async function readGist() {
  const res = await fetch(`https://api.github.com/gists/${GIST_ID}`, {
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) throw new Error(`Gist read failed: ${res.status}`);
  const data = await res.json();
  const parsed = JSON.parse(data.files['zenith.json'].content);
  return {
    reviewCounter: parsed.reviewCounter || 0,
    purchases: parsed.purchases || [],
    suggestions: parsed.suggestions || {},
    tickets: parsed.tickets || {},
    overzichtMessageId: parsed.overzichtMessageId || null,
    legitVotes: parsed.legitVotes || { approve: [], reject: [] },
    legitMessageId: parsed.legitMessageId || null,
    giveaways: parsed.giveaways || {},
    laatsteGiveaways: parsed.laatsteGiveaways || {},
    bans: parsed.bans || [],
    notlegitTickets: parsed.notlegitTickets || {},
    confirmedRejects: parsed.confirmedRejects || [],
    paymentMethodsMessageId: parsed.paymentMethodsMessageId || null,
    products: parsed.products || {},
    productPanelMessageId: parsed.productPanelMessageId || null,
    rulesMessageId: parsed.rulesMessageId || null,
    rrPricingMessageId: parsed.rrPricingMessageId || null,
    retracPricingMessageId: parsed.retracPricingMessageId || null,
    cs2PricingMessageId: parsed.cs2PricingMessageId || null,
    spooferPricingMessageId: parsed.spooferPricingMessageId || null,
    keyOverviewMessageId: parsed.keyOverviewMessageId || null,
    keyOverviewMessageIds: parsed.keyOverviewMessageIds || {},
    keys: parsed.keys || {},
    hwidResetRequests: parsed.hwidResetRequests || [],
    joinTokens: parsed.joinTokens || {},
  };
}
async function writeGist(data) {
  const res = await fetch(`https://api.github.com/gists/${GIST_ID}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ files: { 'zenith.json': { content: JSON.stringify(data, null, 2) } } }),
  });
  if (!res.ok) throw new Error(`Gist write failed: ${res.status}`);
}

async function purgeLunixHx() {
  try {
    const d = await readGist();
    let changed = false;

    for (const [key, rec] of Object.entries(d.keys || {})) {
      const menu = rec && rec.menu;
      if (menu === 'luxis' || menu === 'hx' || String(key).startsWith('LUXIS-') || String(key).startsWith('HX-')) {
        delete d.keys[key];
        changed = true;
      }
    }

    const ids = d.keyOverviewMessageIds || {};
    for (const slug of ['luxis', 'hx']) {
      if (ids[slug]) {
        const channel = await client.channels.fetch(KEY_OVERVIEW_CHANNEL_ID).catch(function () { return null; });
        if (channel) {
          const msg = await channel.messages.fetch(ids[slug]).catch(function () { return null; });
          if (msg && msg.author.id === client.user.id) await msg.delete().catch(function () {});
        }
        delete ids[slug];
        changed = true;
      }
    }

    const beforePurchases = (d.purchases || []).length;
    d.purchases = (d.purchases || []).filter(function (p) {
      const name = String(p.productName || '').toLowerCase();
      return name.indexOf('lunix') === -1 && name.indexOf('luxis') === -1 && name !== 'hx rob run';
    });
    if (d.purchases.length !== beforePurchases) changed = true;

    for (const name of Object.keys(d.products || {})) {
      const lower = String(name).toLowerCase();
      if (lower.indexOf('lunix') !== -1 || lower.indexOf('luxis') !== -1 || lower === 'hx rob run') {
        delete d.products[name];
        changed = true;
      }
    }

    if (changed) await writeGist(d);
    console.log('Removed Lunix/HX data from gist.');
  } catch (e) { console.error('purgeLunixHx:', e.message); }
}

const getReviewCounter = async () => (await readGist()).reviewCounter;
async function writeReviewCounter(n) { const d = await readGist(); d.reviewCounter = n; await writeGist(d); }

// ===== Producten =====
const getProducts = async () => (await readGist()).products;
async function saveProducts(p) { const d = await readGist(); d.products = p; await writeGist(d); }
const getProductPanelMessageId = async () => (await readGist()).productPanelMessageId;
async function setProductPanelMessageId(id) { const d = await readGist(); d.productPanelMessageId = id; await writeGist(d); }

// ===== Purchases =====
const getPurchases = async () => (await readGist()).purchases;
async function savePurchases(p) { const d = await readGist(); d.purchases = p; await writeGist(d); }

async function addPurchase(userId, productName, plan, key, roleId) {
  const purchases = await getPurchases();
  const duration = planDurationMs(plan);
  const endTime = duration === null ? null : Date.now() + duration;
  const filtered = purchases.filter(p => !(p.userId === userId && p.productName === productName));
  filtered.push({ userId, productName, plan, key, roleId, eindTijd: endTime, gestart: Date.now() });
  await savePurchases(filtered);
  return { endTime, duration };
}

async function removePurchase(userId, productName = null) {
  const purchases = await getPurchases();
  let removed;
  let filtered;
  if (productName) {
    removed = purchases.filter(p => p.userId === userId && p.productName === productName);
    filtered = purchases.filter(p => !(p.userId === userId && p.productName === productName));
  } else {
    removed = purchases.filter(p => p.userId === userId);
    filtered = purchases.filter(p => p.userId !== userId);
  }
  await savePurchases(filtered);
  return removed;
}

// ===== Bans =====
const getBans = async () => (await readGist()).bans;
async function saveBans(b) { const d = await readGist(); d.bans = b; await writeGist(d); }
async function addTemporaryBan(userId, guildId, endTime) {
  const bans = await getBans();
  bans.push({ userId, guildId, eindTijd: endTime, gestart: Date.now() });
  await saveBans(bans);
}
async function removeBanRecord(userId, guildId) {
  const bans = await getBans();
  await saveBans(bans.filter(b => !(b.userId === userId && b.guildId === guildId)));
}
async function checkBans() {
  try {
    const bans = await getBans();
    const now = Date.now();
    let changed = false;
    for (const b of bans) {
      if (b.eindTijd > now) continue;
      try {
        const guild = await client.guilds.fetch(b.guildId).catch(() => null);
        if (guild) {
          await guild.bans.remove(b.userId, 'Temporary ban expired').catch(() => {});
          try {
            const log = await client.channels.fetch(BAN_LOG_CHANNEL_ID);
            if (log) {
              await log.send({ embeds: [new EmbedBuilder()
                .setColor(COLOR_LIGHT_BLUE)
                .setDescription(`🔓 <@${b.userId}> auto-unbanned (temporary ban expired)`)
                .setFooter({ text: 'Scorpion', iconURL: LOGO })
                .setTimestamp()] });
            }
          } catch (e) {}
        }
      } catch (e) {}
      changed = true;
    }
    if (changed) await saveBans(bans.filter(b => b.eindTijd > now));
  } catch (e) { console.error('checkBans:', e.message); }
}
function startBanInterval() { checkBans(); setInterval(checkBans, 60000); }

// ===== Suggestions =====
const getSuggestions = async () => (await readGist()).suggestions;
async function saveSuggestions(s) { const d = await readGist(); d.suggestions = s; await writeGist(d); }

function buildSuggestionEmbed(s) {
  return new EmbedBuilder()
    .setTitle('New Suggestion')
    .setColor(COLOR_LIGHT_BLUE)
    .setThumbnail(LOGO)
    .setDescription(s.tekst)
    .addFields(
      { name: 'By', value: `<@${s.auteurId}>`, inline: true },
      { name: 'Votes', value: `✅ ${s.approve.length}  •  ❌ ${s.reject.length}`, inline: true }
    )
    .setFooter({ text: 'Scorpion', iconURL: LOGO })
    .setTimestamp(s.gestart);
}
function buildSuggestionRow(messageId, s) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`suggest_approve_${messageId}`).setLabel(`✅ ${s.approve.length}`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`suggest_reject_${messageId}`).setLabel(`❌ ${s.reject.length}`).setStyle(ButtonStyle.Secondary)
  );
}

// ===== Legit poll =====
const getLegitVotes = async () => (await readGist()).legitVotes;
async function saveLegitVotes(v) { const d = await readGist(); d.legitVotes = v; await writeGist(d); }
const getLegitMessageId = async () => (await readGist()).legitMessageId;
async function setLegitMessageId(id) { const d = await readGist(); d.legitMessageId = id; await writeGist(d); }
const getConfirmedRejects = async () => (await readGist()).confirmedRejects || [];
async function saveConfirmedRejects(list) { const d = await readGist(); d.confirmedRejects = list; await writeGist(d); }

function buildLegitEmbed(votes, confirmedRejects = []) {
  const cc = confirmedRejects.length;
  return new EmbedBuilder()
    .setTitle('Are we legit?')
    .setColor(COLOR_LIGHT_BLUE)
    .setDescription(
      '**No without proof = ban**\n\n' +
      `> ✅ Legit — **${votes.approve.length}**\n` +
      `> ❌ Not legit — **${votes.reject.length}**` +
      (cc > 0 ? `\n> 🟢 Confirmed (with proof) — **${cc}**` : '')
    )
    .setThumbnail(LOGO)
    .setFooter({ text: 'Scorpion', iconURL: LOGO });
}
function buildLegitRow(votes) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('legit_approve').setLabel(`✅ ${votes.approve.length}`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('legit_reject').setLabel(`❌ ${votes.reject.length}`).setStyle(ButtonStyle.Secondary)
  );
}
async function refreshLegitPoll() {
  try {
    const channel = await client.channels.fetch(LEGIT_CHANNEL_ID);
    if (!channel) return;
    const votes = await getLegitVotes();
    const confirmed = await getConfirmedRejects();
    const messageId = await getLegitMessageId();
    if (!messageId) return;
    const msg = await channel.messages.fetch(messageId).catch(() => null);
    if (msg && msg.author.id === client.user.id) {
      await msg.edit({ embeds: [buildLegitEmbed(votes, confirmed)], components: [buildLegitRow(votes)] });
    }
  } catch (e) { console.error('refreshLegitPoll:', e.message); }
}
async function setupLegitPoll() {
  try {
    const channel = await client.channels.fetch(LEGIT_CHANNEL_ID);
    if (!channel) return;
    const votes = await getLegitVotes();
    const confirmed = await getConfirmedRejects();
    const embed = buildLegitEmbed(votes, confirmed);
    const row = buildLegitRow(votes);
    const messageId = await getLegitMessageId();
    if (messageId) {
      const msg = await channel.messages.fetch(messageId).catch(() => null);
      if (msg && msg.author.id === client.user.id) {
        await msg.edit({ embeds: [embed], components: [row] });
        return;
      }
    }
    await clearBotMessages(channel);
    const newMsg = await channel.send({ embeds: [embed], components: [row] });
    await setLegitMessageId(newMsg.id);
  } catch (e) { console.error('setupLegitPoll:', e.message); }
}

// ===== Vote log =====
async function logVote(userId, type, target) {
  try {
    const channel = await client.channels.fetch(VOTE_LOG_CHANNEL_ID);
    if (!channel) return;
    const embed = new EmbedBuilder()
      .setColor(COLOR_LIGHT_BLUE)
      .setDescription(`<@${userId}> voted ${type === 'approve' ? '✅ approve' : '❌ reject'} on ${target}`)
      .setFooter({ text: 'Scorpion', iconURL: LOGO })
      .setTimestamp();
    await channel.send({ embeds: [embed] });
  } catch (e) {}
}

// ===== Review number =====
async function scanChannel(channel) {
  let highest = 0, lastId = null, searching = true;
  while (searching) {
    const options = { limit: 100 };
    if (lastId) options.before = lastId;
    const messages = await channel.messages.fetch(options);
    if (messages.size === 0) break;
    for (const msg of messages.values()) {
      for (const embed of msg.embeds) {
        if (embed.title && embed.title.startsWith('Review #')) {
          const n = parseInt(embed.title.replace('Review #', ''));
          if (!isNaN(n) && n > highest) highest = n;
        }
      }
    }
    lastId = messages.last().id;
    if (messages.size < 100) searching = false;
  }
  return highest;
}
async function nextReviewNumber(channel) {
  try { return (await getReviewCounter()) + 1; }
  catch (e) { return (await scanChannel(channel)) + 1; }
}

// ===== Status =====
let statusToggle = false;
let cachedReviewCounter = 0;
async function getMemberCount() {
  try { const g = await client.guilds.fetch({ guild: GUILD_ID, force: true }); return g.memberCount; }
  catch (e) { return 0; }
}
async function updateStatus() {
  try {
    if (statusToggle) {
      const m = await getMemberCount();
      client.user.setActivity(`${m} Members`, { type: 3 });
    } else {
      client.user.setActivity(`${cachedReviewCounter} Reviews`, { type: 3 });
    }
    statusToggle = !statusToggle;
  } catch (e) {}
}
async function refreshCounterCache() { try { cachedReviewCounter = await getReviewCounter(); } catch (e) {} }
function startStatusInterval() {
  refreshCounterCache();
  updateStatus();
  setInterval(refreshCounterCache, 60000);
  setInterval(updateStatus, STATUS_INTERVAL);
}

// ===== Role expiry (per product) =====
async function checkRoleExpiry() {
  try {
    const guild = await client.guilds.fetch(GUILD_ID);
    const purchases = await getPurchases();
    const now = Date.now();
    const toRemove = [];
    for (const p of purchases) {
      if (p.eindTijd === null || p.eindTijd > now) continue;
      toRemove.push(p);
      try {
        const member = await guild.members.fetch(p.userId).catch(() => null);
        if (member && p.roleId && member.roles.cache.has(p.roleId)) {
          const hasOther = purchases.some(o =>
            o.userId === p.userId && o.productName === p.productName &&
            o.eindTijd !== null && o.eindTijd > now
          );
          if (!hasOther) {
            await member.roles.remove(p.roleId, `Product ${p.productName} expired`).catch(() => {});
            console.log(`Removed role ${p.roleId} from ${p.userId} (${p.productName} expired)`);
          }
        }
      } catch (e) {}
    }
    if (toRemove.length > 0) {
      const remaining = purchases.filter(p => !toRemove.includes(p));
      await savePurchases(remaining);
      await updateOverview();
    }
  } catch (e) { console.error('checkRoleExpiry:', e.message); }
}
function startExpiryInterval() { checkRoleExpiry(); setInterval(checkRoleExpiry, 60000); }

// ===== Clear bot messages =====
async function clearBotMessages(channel) {
  let lastId = null, searching = true;
  while (searching) {
    const options = { limit: 100 };
    if (lastId) options.before = lastId;
    const messages = await channel.messages.fetch(options);
    if (messages.size === 0) break;
    const botMsgs = messages.filter(m => m.author.id === client.user.id);
    for (const msg of botMsgs.values()) await msg.delete().catch(() => {});
    lastId = messages.last().id;
    if (messages.size < 100) searching = false;
  }
}

// ===== Overview =====
const getOverviewMessageId = async () => (await readGist()).overzichtMessageId;
async function setOverviewMessageId(id) { const d = await readGist(); d.overzichtMessageId = id; await writeGist(d); }

const PURCHASE_PAGE_SIZE = 12;
const purchaseOverviewPage = { value: 0 };

function purchaseLineText(p) {
  const remaining = formatRemaining(p.eindTijd === undefined ? null : p.eindTijd);
  const key = p.key ? '`' + p.key + '`' : 'no key';
  const prod = p.productName ? ' [' + p.productName + ']' : '';
  const plan = p.plan || '?';
  return '<@' + p.userId + '>' + prod + ' — ' + plan + ' — ' + remaining + ' — ' + key;
}

function buildOverviewPage(purchases) {
  const list = purchases || [];
  const planOrder = ['1 week', '1 month', 'lifetime'];
  const counts = { '1 week': 0, '1 month': 0, lifetime: 0 };
  for (const p of list) {
    const name = p.plan === 'lifetime' ? 'lifetime' : p.plan;
    if (Object.prototype.hasOwnProperty.call(counts, name)) counts[name]++;
  }

  const sorted = list.slice().sort(function (a, b) {
    const ai = planOrder.indexOf(a.plan === 'lifetime' ? 'lifetime' : a.plan);
    const bi = planOrder.indexOf(b.plan === 'lifetime' ? 'lifetime' : b.plan);
    if (ai !== bi) return ai - bi;
    return (a.eindTijd || 0) - (b.eindTijd || 0);
  });

  const pages = Math.max(1, Math.ceil(sorted.length / PURCHASE_PAGE_SIZE));
  let page = purchaseOverviewPage.value || 0;
  if (page < 0) page = 0;
  if (page > pages - 1) page = pages - 1;
  purchaseOverviewPage.value = page;

  const shown = sorted
    .slice(page * PURCHASE_PAGE_SIZE, (page + 1) * PURCHASE_PAGE_SIZE)
    .map(purchaseLineText)
    .join('\n');

  const embed = new EmbedBuilder()
    .setTitle('Active Purchases')
    .setColor(COLOR_LIGHT_BLUE)
    .setThumbnail(LOGO)
    .setDescription(shown || '*No active purchases.*')
    .addFields(
      { name: '**1 week**', value: String(counts['1 week']), inline: true },
      { name: '**1 month**', value: String(counts['1 month']), inline: true },
      { name: '**lifetime**', value: String(counts.lifetime), inline: true },
      { name: 'Total', value: String(sorted.length), inline: true }
    )
    .setFooter({ text: 'Scorpion · page ' + (page + 1) + '/' + pages, iconURL: LOGO })
    .setTimestamp();

  const components = [];
  if (pages > 1) {
    components.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('purchasepage_' + (page - 1))
        .setEmoji('◀').setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
      new ButtonBuilder()
        .setCustomId('purchasepage_' + page)
        .setLabel((page + 1) + '/' + pages)
        .setStyle(ButtonStyle.Secondary).setDisabled(true),
      new ButtonBuilder()
        .setCustomId('purchasepage_' + (page + 1))
        .setEmoji('▶').setStyle(ButtonStyle.Secondary).setDisabled(page === pages - 1)
    ));
  }
  return { embed: embed, components: components };
}

async function updateOverview() {
  try {
    const channel = await client.channels.fetch(PURCHASE_LOG_CHANNEL_ID);
    if (!channel) return;
    const view = buildOverviewPage(await getPurchases());
    const messageId = await getOverviewMessageId();
    if (messageId) {
      try {
        const msg = await channel.messages.fetch(messageId);
        if (msg && msg.author.id === client.user.id) {
          await msg.edit({ embeds: [view.embed], components: view.components });
          return;
        }
      } catch (e) {}
    }
    await clearBotMessages(channel);
    const newMsg = await channel.send({ embeds: [view.embed], components: view.components });
    await setOverviewMessageId(newMsg.id);
  } catch (e) { console.error('updateOverview:', e.message); }
}
async function restartOverview() {
  try {
    const channel = await client.channels.fetch(PURCHASE_LOG_CHANNEL_ID);
    if (!channel) return;
    await clearBotMessages(channel);
    const view = buildOverviewPage(await getPurchases());
    const newMsg = await channel.send({ embeds: [view.embed], components: view.components });
    await setOverviewMessageId(newMsg.id);
  } catch (e) { console.error('restartOverview:', e.message); }
}
function startOverviewInterval() { updateOverview(); setInterval(updateOverview, 60000); }

// ===== Key overview =====
const KEY_PAGE_SIZE = 40;
const keyOverviewPages = Object.create(null);

async function setKeyOverviewMessageId(menuSlug, id) {
  const d = await readGist();
  if (!d.keyOverviewMessageIds || typeof d.keyOverviewMessageIds !== 'object') d.keyOverviewMessageIds = {};
  d.keyOverviewMessageIds[menuSlug] = id;
  await writeGist(d);
}

function keyStatusLabel(rec) {
  if (rec.banned) return '🚫 revoked';
  if (rec.paused) return '⏸️ paused';
  if (!rec.hwid) return '🟡 not activated';
  if (rec.expiresAt !== null && rec.expiresAt !== undefined && Date.now() > rec.expiresAt) return '🔴 expired';
  return '🟢 active';
}

function keyStatusRank(rec) {
  if (rec.banned) return 5;
  if (rec.paused) return 2;
  if (!rec.hwid) return 1;
  if (rec.expiresAt !== null && rec.expiresAt !== undefined && Date.now() > rec.expiresAt) return 3;
  return 0;
}

function keyLineText(key, rec) {
  const plan = rec.plan || '?';
  const status = keyStatusLabel(rec);
  const exp = rec.expiresAt === null || rec.expiresAt === undefined
    ? (rec.activatedAt ? 'Lifetime' : 'not activated')
    : formatRemaining(rec.expiresAt);
  return '`' + key + '` — ' + plan + ' — ' + status + ' — ' + exp;
}

function buildKeyOverviewPage(menuSlug, allKeys) {
  const entries = Object.entries(allKeys)
    .filter(function (e) { return keyMenuOf(e[1]) === menuSlug; })
    .sort(function (a, b) {
      const ra = keyStatusRank(a[1]);
      const rb = keyStatusRank(b[1]);
      if (ra !== rb) return ra - rb;
      return (b[1].createdAt || 0) - (a[1].createdAt || 0);
    });

  const pages = Math.max(1, Math.ceil(entries.length / KEY_PAGE_SIZE));
  let page = keyOverviewPages[menuSlug] || 0;
  if (page < 0) page = 0;
  if (page > pages - 1) page = pages - 1;
  keyOverviewPages[menuSlug] = page;

  const shown = entries
    .slice(page * KEY_PAGE_SIZE, (page + 1) * KEY_PAGE_SIZE)
    .map(function (e) { return keyLineText(e[0], e[1]); })
    .join('\n');

  const menu = MENUS[menuSlug];
  const embed = new EmbedBuilder()
    .setTitle('🔑 ' + (menu ? menu.title : menuSlug))
    .setColor(KEY_EMBED_COLOR)
    .setThumbnail(LOGO)
    .setDescription(shown || '*No keys yet.*')
    .setFooter({ text: 'Scorpion · ' + entries.length + ' keys · page ' + (page + 1) + '/' + pages, iconURL: LOGO })
    .setTimestamp();

  const components = [];
  if (pages > 1) {
    components.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('keypage_' + menuSlug + '_' + (page - 1))
        .setEmoji('◀').setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
      new ButtonBuilder()
        .setCustomId('keypage_' + menuSlug + '_' + page)
        .setLabel((page + 1) + '/' + pages)
        .setStyle(ButtonStyle.Secondary).setDisabled(true),
      new ButtonBuilder()
        .setCustomId('keypage_' + menuSlug + '_' + (page + 1))
        .setEmoji('▶').setStyle(ButtonStyle.Secondary).setDisabled(page === pages - 1)
    ));
  }
  return { embed: embed, components: components };
}

async function updateKeyOverview() {
  try {
    const channel = await client.channels.fetch(KEY_OVERVIEW_CHANNEL_ID).catch(function () { return null; });
    if (!channel) return;
    const data = await readGist();
    const allKeys = data.keys || {};
    const ids = data.keyOverviewMessageIds || {};

    for (const slug of Object.keys(MENUS)) {
      const view = buildKeyOverviewPage(slug, allKeys);
      const msgId = ids[slug];
      if (msgId) {
        const msg = await channel.messages.fetch(msgId).catch(function () { return null; });
        if (msg && msg.author.id === client.user.id) {
          await msg.edit({ embeds: [view.embed], components: view.components });
          continue;
        }
      }
      const newMsg = await channel.send({ embeds: [view.embed], components: view.components });
      await setKeyOverviewMessageId(slug, newMsg.id);
    }
  } catch (e) { console.error('updateKeyOverview:', e.message); }
}

function startKeyOverviewInterval() {
  updateKeyOverview();
  setInterval(updateKeyOverview, 60000);
}

// ===== Tickets =====
const getTickets = async () => (await readGist()).tickets;
async function saveTickets(t) { const d = await readGist(); d.tickets = t; await writeGist(d); }

async function saveHwidResetRequests(list) {
  const d = await readGist();
  d.hwidResetRequests = list;
  await writeGist(d);
}

// ===== Rules message =====
async function updateRulesMessage() {
  try {
    const channel = await client.channels.fetch(RULES_CHANNEL_ID).catch(function () { return null; });
    if (!channel) return;
    const d = await readGist();
    const embed = new EmbedBuilder()
      .setTitle('Scorpion Rules')
      .setColor(COLOR_LIGHT_BLUE)
      .setThumbnail(LOGO)
      .setDescription(RULES_TEXT)
      .setFooter({ text: 'Scorpion', iconURL: LOGO })
      .setTimestamp();
    const row = siteRulesButton('Accept Rules');
    if (d.rulesMessageId) {
      const msg = await channel.messages.fetch(d.rulesMessageId).catch(function () { return null; });
      if (msg && msg.author.id === client.user.id) {
        await msg.edit({ embeds: [embed], components: [row] });
        return;
      }
    }
    await clearBotMessages(channel);
    const newMsg = await channel.send({ embeds: [embed], components: [row] });
    d.rulesMessageId = newMsg.id;
    await writeGist(d);
  } catch (e) { console.error('updateRulesMessage:', e.message); }
}

// ===== Ready =====
client.once('ready', async () => {
  loginState.status = 'ready';
  console.log('Bot ready as ' + client.user.tag);
  try { await purgeLunixHx(); } catch (e) {}
  startStatusInterval();
  startBanInterval();
  startExpiryInterval();
  startOverviewInterval();
  startKeyOverviewInterval();
  updateRulesMessage().catch(function () {});
  setupLegitPoll().catch(function () {});
});

// ===== Interaction handler =====
client.on('interactionCreate', async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      if (await keyApi.handleInteraction(interaction)) return;
      // Overige commands (purchase, delivered, etc.) blijven buiten scope van deze wijziging.
      return;
    }

    if (interaction.isButton()) {
      const id = interaction.customId;
      if (id.startsWith('keypage_')) {
        const parts = id.split('_');
        const menuSlug = parts[1];
        const page = parseInt(parts[2], 10);
        if (MENUS[menuSlug] && !isNaN(page)) {
          keyOverviewPages[menuSlug] = page;
          await updateKeyOverview();
          await interaction.deferUpdate().catch(function () {});
        }
        return;
      }
      if (id.startsWith('purchasepage_')) {
        const page = parseInt(id.split('_')[1], 10);
        if (!isNaN(page)) {
          purchaseOverviewPage.value = page;
          await updateOverview();
          await interaction.deferUpdate().catch(function () {});
        }
        return;
      }
    }
  } catch (e) {
    console.error('interactionCreate:', e && e.message);
  }
});

client.login(TOKEN).catch(function (e) {
  loginState.status = 'login failed';
  loginState.error = e && e.message ? e.message : String(e);
  console.error('login failed:', loginState.error);
});
