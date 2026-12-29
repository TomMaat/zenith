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
// HMAC secret for signing /auth/login replies. Must match kAuthSecret in
// AntiCrack.hpp. Override it on Render with your own AUTH_SECRET.
const AUTH_SECRET = process.env.AUTH_SECRET || '76f701f25b2af7801d726c117a0853f944cc0309a5fb40e4';
const LOGO = process.env.LOGO_URL || 'https://cdn.discordapp.com/attachments/1548623388841607259/1583433574370123827/Z_logo_rood.gif?ex=6b265eee&is=6b250d6e&hm=33f59c5665f54419c6f77a90b2cd49773c930b97a44bacdc896346647ad9870a&';
const PORT = process.env.PORT || 3000;
// Website flow. The static Netlify page never sees the client secret: Discord
// redirects back to the bot's own HTTP server, which does the token exchange.
const CLIENT_SECRET = process.env.CLIENT_SECRET || '';
const PUBLIC_URL = (process.env.BOT_PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
// FILL: set SITE_URL (and SERVER_INVITE_URL) on Render / in the deploy env.
const SITE_URL = (process.env.SITE_URL || 'https://YOUR-SITE.netlify.app').replace(/\/$/, '');
const SERVER_INVITE_URL = process.env.SERVER_INVITE_URL || '';
const VERIFY_LOG_CHANNEL_ID = process.env.VERIFY_LOG_CHANNEL_ID || '1583226759912886385';
const REQUIRED_ENV = ['DISCORD_TOKEN', 'CLIENT_ID', 'GUILD_ID', 'GIST_ID', 'GITHUB_TOKEN', 'CLIENT_SECRET', 'SITE_URL'];
const missingSetupEnv = REQUIRED_ENV.filter(function (name) { return !process.env[name]; });
if (missingSetupEnv.length) console.warn('[setup] missing env vars: ' + missingSetupEnv.join(', '));

// ============================================================================
//  License keys  -  per menu (FiveM, Rob Run)  -  HWID bound
//  Storage: the same GitHub gist the bot already uses ("keys" field).
//  Existing keys have no "menu" field and stay FiveM (kept as-is).
//  API:     POST /auth/login   { "key": "ZENITH-....", "hwid": "<hash>" }
//           GET  /auth/ping
//  readGist/writeGist are function declarations, so they are hoisted and can be
//  used here even though they are defined further down in this file.
// ============================================================================

// Only these two Discord accounts may use the key commands.
const KEY_ADMIN_IDS = new Set([
  '1033753872927293520',
  '710623438657683486',
  '1567885438247641110',
]);

// /newloader posts here. The download site itself is announced in the other one.
const LOADER_ANNOUNCE_CHANNEL_ID = process.env.LOADER_ANNOUNCE_CHANNEL_ID || '1583226694712430632';
const SITE_INFO_CHANNEL_ID = process.env.SITE_INFO_CHANNEL_ID || '1583226656670359582';

// Owner account allowed to publish a loader build through the website button.
// Override on Render with OWNER_KEY / OWNER_NAME if the key ever changes.
const OWNER_KEY = (process.env.OWNER_KEY || 'ZENITH-PR2K-DPCT-HHX3-UX7R').toUpperCase();
const OWNER_NAME = process.env.OWNER_NAME || 'Tom';

const KEY_PREFIX = 'ZENITH';
const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const KEY_PATTERN = /^ZENITH-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

// Plan -> duration. null = lifetime.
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

// Rob Run has no weekly plan.
const RR_PLAN_CHOICES = [
  { name: '1 month', value: '1 month' },
  { name: 'Lifetime', value: 'lifetime' },
];

// The downloadable FiveM loader (kept for the site / admin upload).
const FIVEM = {
  slug: 'fivem',
  name: 'FiveM',
  plans: ['1 week', '1 month', 'lifetime'],
  exe: 'Antigravity.exe',
  file: 'download/Antigravity.exe',
};

// Every menu has its own gen command and its own embed in the key channel.
// Keys from the old single-menu system have no "menu" field -> FiveM.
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
  spoofer: { slug: 'spoofer', name: 'Zenith Spoofer', title: 'Zenith Spoofer Keys', command: 'spoofergen',
             plans: ['1 month', 'lifetime'], choices: RR_PLAN_CHOICES },
  fivemv2: { slug: 'fivemv2', name: 'FiveM V2', title: 'FiveM V2 Keys', command: 'fivemv2gen',
             plans: ['1 week', '1 month', 'lifetime'], choices: PLAN_CHOICES },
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

const KEY_EMBED_COLOR = 0x8B0000;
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
  const match = bare.match(/^(ZENITH)([A-Z0-9]{16})$/);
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

// Raw (binary) body reader for the owner loader upload.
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

// Newest loader published through the site button. In-memory only: a Render
// restart clears it and the Netlify copy (download/Antigravity.exe) is used.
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

  // HMAC of "key|hwid|expiresAt" so the client can reject fake servers.
  function signAuth(key, hwid, expiresAt) {
    const token = (expiresAt === null || expiresAt === undefined) ? 'null' : String(expiresAt);
    return crypto.createHmac('sha256', AUTH_SECRET)
      .update(key + '|' + hwid + '|' + token)
      .digest('hex');
  }

  // HMAC for the website check (no HWID, read-only).
  function signWeb(key, expiresAt) {
    const token = (expiresAt === null || expiresAt === undefined) ? 'null' : String(expiresAt);
    return crypto.createHmac('sha256', AUTH_SECRET)
      .update(key + '|web|' + token)
      .digest('hex');
  }

  // Serialize every read-modify-write of the gist so concurrent logins and
  // admin commands cannot clobber each other.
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

  // ---- auth ----------------------------------------------------------------

  function authLogin(key, hwid, username, product) {
    return mutate(function (keys) {
      const rec = keys[key];
      if (!rec) return { result: { status: 401, body: { ok: false, error: 'invalid_key' } }, dirty: false };
      if (product && (rec.menu || 'fivem') !== product) {
        return { result: { status: 403, body: { ok: false, error: 'product_mismatch' } }, dirty: false };
      }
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

      // Keep the display name the user typed in the loader (shown in /keyinfo).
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

  // Read-only check used by the website. Does NOT bind a HWID and does NOT
  // touch the gist, so a web login can never block the real loader login.
  function authCheck(key, username) {
    // The owner key always signs in on the site; it is what unlocks the
    // "Manage build" panel. It does not need a gist record for the web check.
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

      // The name typed on the website must match the account bound to the key.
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

  // ---- http ----------------------------------------------------------------

  async function handleAuthRequest(req, res, url) {
    // CORS preflight from the Netlify site.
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
      sendJson(res, 200, { ok: true, service: 'zenith-auth' });
      return;
    }

    // Website login: name + key, read-only (never binds a HWID).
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
        const out = await authLogin(key, hwid, username, typeof body.product === 'string' ? body.product.slice(0, 32) : '');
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

    // Owner-only: publish a new FiveM loader build from the site button.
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

    // Single FiveM catalog (kept for older site links).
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

    // Metadata for the build published through the button.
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

    // The uploaded FiveM loader itself.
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

  // Synchronous router: returns true when the request belongs to the auth API.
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

  // ---- admin commands -----------------------------------------------------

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
      name: 'spoofergen',
      description: 'Generate Zenith Spoofer license keys',
      options: [
        { name: 'plan', description: 'Plan for the keys', type: 3, required: true, choices: RR_PLAN_CHOICES },
        { name: 'amount', description: 'How many keys (1-25)', type: 4, required: false, min_value: 1, max_value: 25 },
        { name: 'note', description: 'Optional note', type: 3, required: false },
      ],
    },
    {
      name: 'fivemv2gen',
      description: 'Generate FiveM V2 license keys',
      options: [
        { name: 'plan', description: 'Plan for the keys', type: 3, required: true, choices: PLAN_CHOICES },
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
      ]).setFooter({ text: 'Zenith' }).setTimestamp()],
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
      ]).setFooter({ text: 'Zenith' }).setTimestamp()],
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

    // Wordt /keyreset in een HWID-reset ticket gebruikt? Markeer het verzoek als afgehandeld.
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
      ]).setFooter({ text: 'Zenith' }).setTimestamp()],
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

      // resume: shift the expiry by the time spent paused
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

      // Not activated yet: shift the duration that starts at activation.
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

  // Owner-only: announce a loader you uploaded by hand. Nothing is posted
  // automatically — this command is the only thing that sends the message.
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
        'A new **Zenith** FiveM build is now live.\n\n' +
        '**Download** — the site can be found in <#' + SITE_INFO_CHANNEL_ID + '>.\n' +
        '**Access** — sign in with your name and license key.'
      )
      .addFields(
        { name: 'Product', value: FIVEM.name, inline: true },
        { name: 'Version', value: version ? '`v' + version + '`' : '`latest`', inline: true },
        { name: 'Status', value: '🟢 Live', inline: true }
      )
      .setFooter({ text: 'Zenith', iconURL: LOGO })
      .setTimestamp();

    const payload = { embeds: [embed] };
    if (ping) payload.content = '@here';

    await channel.send(payload);
    await i.reply({ content: '✅ Announcement posted in <#' + LOADER_ANNOUNCE_CHANNEL_ID + '>.', ephemeral: true });
  }

  async function handleInteraction(i) {
    if (!i.isChatInputCommand()) return false;

    const name = i.commandName;
    const known = ['fivemgen', 'rrgen', 'retracgen', 'cs2gen', 'premgen', 'spoofergen', 'fivemv2gen', 'keyinfo', 'keyreset', 'keyrevoke', 'keylist', 'pause', 'extend', 'shorten', 'newloader'];
    if (known.indexOf(name) === -1) return false;

    // Owners may use everything. The spoofer support role may only use /keyinfo and /keyreset.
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
      else if (name === 'spoofergen') await cmdGen(i, 'spoofer');
      else if (name === 'fivemv2gen') await cmdGen(i, 'fivemv2');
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

  // ---- used by /purchase --------------------------------------------------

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

  // HWID reset door staff (ticket modal) — geeft record terug of foutcode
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
const COLOR_LIGHT_BLUE = 0x8B0000;
const COLOR_RED = 0x8B0000;
const COLOR_GOLD = 0x8B0000;
const COLOR_DARK = 0x8B0000;

// ===== Settings — New Zenith server IDs =====
const CUSTOMER_ROLE_ID = process.env.CUSTOMER_ROLE_ID || '1583226437442474187';
const REVIEW_CHANNEL_ID = process.env.REVIEW_CHANNEL_ID || '1583226607076905141';
const PURCHASE_ROLE_ID = process.env.PURCHASE_ROLE_ID || '1583226503166951677';
const PURCHASE_LOG_CHANNEL_ID = process.env.PURCHASE_LOG_CHANNEL_ID || '1583226739457396848';
const SUGGESTIE_CHANNEL_ID = process.env.SUGGESTIE_CHANNEL_ID || '1583226631730761758';
const RULES_CHANNEL_ID = process.env.RULES_CHANNEL_ID || '1583226687783571647';
const VERIFY_ROLE_ID = process.env.VERIFY_ROLE_ID || '1583226432195403786';
const PRICING_CHANNEL_ID = process.env.PRICING_CHANNEL_ID || '1583226641511874630';
const RR_PRICING_CHANNEL_ID = process.env.RR_PRICING_CHANNEL_ID || '1583226799213650151';
const RETRAC_PRICING_CHANNEL_ID = process.env.RETRAC_PRICING_CHANNEL_ID || '1583226637657313471';
const CS2_PRICING_CHANNEL_ID = process.env.CS2_PRICING_CHANNEL_ID || '1583226865714204873';
const SPOOFER_PRICING_CHANNEL_ID = process.env.SPOOFER_PRICING_CHANNEL_ID || '1583226575309242398';
const TICKET_PANEL_CHANNEL_ID = process.env.TICKET_PANEL_CHANNEL_ID || '1583226662412099775';
const TICKET_SUPPORT_ROLE_ID = process.env.TICKET_SUPPORT_ROLE_ID || '1583226503166951677';
const SPOOFER_SUPPORT_ROLE_ID = process.env.SPOOFER_SUPPORT_ROLE_ID || '1583226491733549057';
const TICKET_TAG_ROLE_ID = process.env.TICKET_TAG_ROLE_ID || '1583226482250092605';
const TICKET_TRANSCRIPT_CHANNEL_ID = process.env.TICKET_TRANSCRIPT_CHANNEL_ID || '1583226869954641961';
const LEGIT_CHANNEL_ID = process.env.LEGIT_CHANNEL_ID || '1583226705114431590';
const VOTE_LOG_CHANNEL_ID = process.env.VOTE_LOG_CHANNEL_ID || '1583226759912886385';
const BAN_LOG_CHANNEL_ID = process.env.BAN_LOG_CHANNEL_ID || '1583226759912886385';
const NOT_LEGIT_TICKET_CATEGORY_ID = process.env.NOT_LEGIT_TICKET_CATEGORY_ID || '1583226568124137623';
const PAYMENT_METHODS_CHANNEL_ID = process.env.PAYMENT_METHODS_CHANNEL_ID || '1583226742880079984';
const PRODUCT_PANEL_CHANNEL_ID = process.env.PRODUCT_PANEL_CHANNEL_ID || '1583226733291638854';
const KEY_OVERVIEW_CHANNEL_ID = process.env.KEY_OVERVIEW_CHANNEL_ID || '1583226837255987271';
// FiveM logs via webhook (see logFivemEvent below).
const FIVEM_LOG_WEBHOOK_URL = process.env.FIVEM_LOG_WEBHOOK_URL || 'https://discord.com/api/webhooks/1567855671477800990/VO87h0JCyZLO5l3igeAFBdRwQG7e7AkxNYh-wIzQww9MaRRqqwzdoGiJrnGiaJ-oQfl9';
// These owner/test keys are never shown in the "opened" log.
const HIDDEN_LOG_KEYS = new Set([
  'ZENITH-PR2K-DPCT-HHX3-UX7R',
  'ZENITH-ZMGV-GUX6-H7AV-9JXB',
  'ZENITH-AGD8-Q7PN-4DS8-34LA',
]);
const WELCOME_CHANNEL_ID = process.env.WELCOME_CHANNEL_ID || '1583226726060662984';
const STATUS_INTERVAL = 8000;

// HWID reset log + categorie
const HWID_RESET_LOG_CHANNEL_ID = process.env.HWID_RESET_LOG_CHANNEL_ID || '1583226869954641961';
const HWID_RESET_CATEGORY_ID = process.env.HWID_RESET_CATEGORY_ID || '1583226564462772406';

// ===== Payment Methods =====
const PAYMENT_METHODS = {
  ideal:  { name: 'iDeal',        emoji: '<:ideal:1583431897642573914>' },
  tikkie: { name: 'Tikkie',       emoji: '<:tikkie:1583432661261885502>' },
  paypal: { name: 'PayPal',       emoji: '<:paypal:1583432601715081236>' },
  crypto: { name: 'Crypto (LTC)', emoji: '<:ltc:1583432623089258719>' },
  bank:   { name: 'Bank Transfer', emoji: '<:bank:1583432641292533834>' },
};

// Ticket category IDs
const SUPPORT_TICKET_CATEGORY_ID = process.env.SUPPORT_TICKET_CATEGORY_ID || '1583226554018832598';
const PURCHASE_TICKET_CATEGORY_ID = process.env.PURCHASE_TICKET_CATEGORY_ID || '1583226557411893412';
const BUG_TICKET_CATEGORY_ID = process.env.BUG_TICKET_CATEGORY_ID || '1583226560939298846';

const TICKET_CATEGORIES = {
  support: { name: 'Support', prefix: 'support', categoryId: SUPPORT_TICKET_CATEGORY_ID, emoji: '🎫', color: COLOR_LIGHT_BLUE },
  purchase: { name: 'Purchase', prefix: 'purchase', categoryId: PURCHASE_TICKET_CATEGORY_ID, emoji: '🛒', color: COLOR_LIGHT_BLUE },
  bug: { name: 'Bug', prefix: 'bug', categoryId: BUG_TICKET_CATEGORY_ID, emoji: '⚠️', color: COLOR_RED },
  notlegit: { name: 'Not Legit Proof', prefix: 'notlegit', categoryId: NOT_LEGIT_TICKET_CATEGORY_ID, emoji: '❌', color: COLOR_RED },
  hwidreset: { name: 'HWID Reset', prefix: 'hwidreset', categoryId: HWID_RESET_CATEGORY_ID, emoji: '🔄', color: COLOR_LIGHT_BLUE },
};

// ===== Rules =====
const RULES_TEXT =
  "**1. PAYMENTS**\n> • Only use the official payment methods provided by Zenith.\n> • Double-check your order and total price before paying.\n> • Fake payment proofs and fraud are strictly prohibited.\n> • Never send payments to unofficial accounts.\n\n" +
  "**2. ORDERS**\n> • Check your order carefully before completing your purchase.\n> • Always provide accurate information.\n> • Delivery times may vary depending on the product.\n> • Open a ticket if you experience any issues with your order.\n\n" +
  "**3. REFUNDS**\n> • Submit all refund requests through a ticket.\n> • Refund requests are handled according to applicable policies and laws.\n> • All applicable consumer rights remain valid.\n\n" +
  "**4. FRAUD AND ABUSE**\n> • Scamming, fraud, and abuse are strictly prohibited.\n> • False claims regarding payments or orders are not allowed.\n\n" +
  "**5. CUSTOMER SUPPORT**\n> • Open a ticket if you need assistance.\n> • Do not spam tickets or create multiple tickets for the same issue.\n> • Remain respectful towards staff members.\n> • Never share your passwords or sensitive information.\n\n" +
  "**6. ADVERTISING**\n> • Advertising other shops without permission is prohibited.\n> • Spam and unsolicited promotional messages are not allowed.\n> • Advertising is only permitted in designated channels.\n\n" +
  "*Thank you for choosing Zenith.*";

// ===== Website / Discord OAuth ============================================
// The Netlify page is static. Token exchange and role assignment happen here,
// where CLIENT_SECRET lives. Registered redirect URI: <PUBLIC_URL>/oauth/callback.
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

function rulesButton(count) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('verify_accept_rules')
      .setLabel('✅ ' + count + ' — Accept rules')
      .setStyle(ButtonStyle.Secondary)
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

async function logVerification(botClient, member, session) {
  const channel = await botClient.channels.fetch(VERIFY_LOG_CHANNEL_ID).catch(() => null);
  if (!channel || typeof channel.send !== 'function') return;
  const createdAt = snowflakeCreatedAt(session.uid);
  const createdSec = Math.floor(createdAt / 1000);
  const verifiedSec = Math.floor(Date.now() / 1000);
  const avatarUrl = discordAvatarUrl(session.uid, session.avatar);
  const embed = new EmbedBuilder()
    .setTitle('Verified — rules accepted')
    .setColor(0x2ecc71)
    .setThumbnail(avatarUrl || LOGO)
    .addFields(
      { name: 'Discord ID', value: '`' + session.uid + '`', inline: true },
      { name: 'Username', value: String(session.username || 'unknown').slice(0, 64), inline: true },
      { name: 'Server name', value: String(member.displayName || session.username || 'unknown').slice(0, 64), inline: true },
      { name: 'Account created', value: '<t:' + createdSec + ':F>\n<t:' + createdSec + ':R>', inline: true },
      { name: 'Account age', value: accountAgeLabel(Date.now() - createdAt), inline: true },
      { name: 'Verified at', value: '<t:' + verifiedSec + ':F>', inline: false },
    )
    .setFooter({ text: 'Zenith verification · ' + session.uid, iconURL: LOGO })
    .setTimestamp();
  await channel.send({ embeds: [embed] });
}

function createSiteApi(getClient) {
  const states = new Map();
  // User OAuth tokens stay server-side. The browser only gets an opaque handle.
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
      url === '/oauth/callback';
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


      sendJson(res, 404, { ok: false, error: 'not_found' });
    })().catch((e) => {
      console.error('site api:', e.message);
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: 'server_error' });
    });
    return true;
  }

  return { handleHttp };
}

// ===== FiveM cheat log (via Discord webhook) =====
async function logFivemEvent(title, fields) {
  try {
    if (!FIVEM_LOG_WEBHOOK_URL || FIVEM_LOG_WEBHOOK_URL === 'FILL_ME') return;
    const embed = new EmbedBuilder()
      .setTitle(title)
      .setColor(COLOR_LIGHT_BLUE)
      .setThumbnail(LOGO)
      .addFields(fields)
      .setFooter({ text: 'Zenith', iconURL: LOGO })
      .setTimestamp();
    await fetch(FIVEM_LOG_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ embeds: [embed.toJSON()] }),
    });
  } catch (e) { console.error('fivem log:', e && e.message); }
}

let loginState = { status: 'starting', error: null };
let gatewayCheck = { status: 'pending' };
let tokenCheck = { status: 'pending' };
const DISCORD_UA = 'DiscordBot (https://zenith-h8r1.onrender.com, 1.0.0)';

// Render's shared IP can get a Cloudflare 429 from discord.com. Keep probing so
// /botstatus shows the real state instead of a one-time boot result.
async function probeDiscord() {
  try {
    const r = await fetch('https://discord.com/api/v10/gateway', { headers: { 'User-Agent': DISCORD_UA } });
    const t = await r.text();
    gatewayCheck = { status: r.ok ? 'ok' : 'http_' + r.status, http: r.status, body: t.slice(0, 300) };
    if (r.status === 429) console.error('[discord] 429 on /gateway (Cloudflare block / rate limit from this server IP)');
  } catch (e) {
    gatewayCheck = { status: 'error', error: e && e.message ? e.message : String(e) };
  }
  try {
    const r = await fetch('https://discord.com/api/v10/users/@me', {
      headers: { Authorization: 'Bot ' + TOKEN, 'User-Agent': DISCORD_UA },
    });
    const t = await r.text();
    let j = null;
    try { j = JSON.parse(t); } catch (e) {}
    tokenCheck = { status: r.status === 200 ? 'valid' : 'http_' + r.status, http: r.status,
                   id: j && j.id ? j.id : null, username: j && j.username ? j.username : null };
  } catch (e) {
    tokenCheck = { status: 'error', error: e && e.message ? e.message : String(e) };
  }
}
probeDiscord();
const probeInterval = setInterval(function () { if (!client.readyAt) probeDiscord(); }, 60000);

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
  presence: { status: 'online', activities: [{ name: 'Zenith', type: 3 }] },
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
  {
    name: 'info',
    description: 'Show full history of a user or key (all keys, products, purchases)',
    options: [
      { name: 'user', description: 'Look up by Discord user', type: 6, required: false },
      { name: 'key', description: 'Look up by license key', type: 3, required: false },
    ],
  },
  ...keyApi.commands,
];

// A stale interaction (user clicked an old button) must never take the process down.
process.on('unhandledRejection', function (reason) {
  const code = reason && (reason.code || (reason.rawError && reason.rawError.code));
  if (code === 10062 || code === 40060) return; // Unknown interaction / already acknowledged
  console.error('unhandledRejection:', reason && reason.message ? reason.message : reason);
});
client.on('error', function (e) { console.error('client error:', e && e.message); });

const rest = new REST({ version: '10' }).setToken(TOKEN);
(async () => {
  try {
    await rest.put(Routes.applicationCommands(CLIENT_ID), { body: [] });
    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });
    console.log('Commands loaded');
  } catch (e) { console.error(e); }
})();

// ===== Gist =====
// Short-lived in-memory gist cache to avoid burning the GitHub API rate limit.
let gistCache = null;
let gistCacheAt = 0;
const GIST_CACHE_MS = 4000;

async function readGist() {
  if (gistCache && Date.now() - gistCacheAt < GIST_CACHE_MS) return structuredClone(gistCache);
  const res = await fetch(`https://api.github.com/gists/${GIST_ID}`, {
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) throw new Error(`Gist read failed: ${res.status}`);
  const data = await res.json();
  const parsed = JSON.parse(data.files['zenith.json'].content);
  const out = {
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
  gistCache = out;
  gistCacheAt = Date.now();
  return structuredClone(out);
}
async function writeGist(data) {
  const body = JSON.stringify({ files: { 'zenith.json': { content: JSON.stringify(data, null, 2) } } });
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise(function (r) { setTimeout(r, 2500 * attempt); });
    const res = await fetch(`https://api.github.com/gists/${GIST_ID}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
      body,
    });
    if (res.ok) {
      gistCache = structuredClone(data);
      gistCacheAt = Date.now();
      return;
    }
    const text = await res.text().catch(function () { return ''; });
    if (res.status === 403 && attempt < 2 && /rate limit/i.test(text)) continue;
    throw new Error(`Gist write failed: ${res.status}${text ? ' ' + text.slice(0, 140) : ''}`);
  }
}

// One-time cleanup: remove Lunix Rob Run and HX Rob Run from keys/overviews/purchases.
async function purgeLunixHx() {
  try {
    const d = await readGist();
    let changed = false;

    for (const [key, rec] of Object.entries(d.keys || {})) {
      const menu = rec && rec.menu;
      if (menu === 'luxis' || menu === 'hx' || menu === 'roblox' || String(key).startsWith('LUXIS-') || String(key).startsWith('HX-')) {
        delete d.keys[key];
        changed = true;
      }
    }

    const ids = d.keyOverviewMessageIds || {};
    for (const slug of ['luxis', 'hx', 'roblox']) {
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
      return name.indexOf('lunix') === -1 && name.indexOf('luxis') === -1 && name !== 'hx rob run' && name !== 'roblox';
    });
    if (d.purchases.length !== beforePurchases) changed = true;

    for (const name of Object.keys(d.products || {})) {
      const lower = String(name).toLowerCase();
      if (lower.indexOf('lunix') !== -1 || lower.indexOf('luxis') !== -1 || lower === 'hx rob run' || lower === 'roblox') {
        delete d.products[name];
        changed = true;
      }
    }

    if (changed) await writeGist(d);
    console.log('Removed Lunix/HX/Roblox data from gist.');
  } catch (e) { console.error('purgeLunixHx:', e.message); }
}

// Review teller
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
                .setFooter({ text: 'Zenith', iconURL: LOGO })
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
function startBanInterval() { checkBans(); setInterval(checkBans, 180000); }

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
    .setFooter({ text: 'Zenith', iconURL: LOGO })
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
    .setFooter({ text: 'Zenith', iconURL: LOGO });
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
      .setFooter({ text: 'Zenith', iconURL: LOGO })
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
  setInterval(refreshCounterCache, 180000);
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
function startExpiryInterval() { checkRoleExpiry(); setInterval(checkRoleExpiry, 180000); }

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

// The overview is paginated: every purchase gets its own line instead of the
// 1024-character field limit silently cutting the list off.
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
    .setFooter({ text: 'Zenith · page ' + (page + 1) + '/' + pages, iconURL: LOGO })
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
function startOverviewInterval() { updateOverview(); setInterval(updateOverview, 180000); }

// ===== Key overview =====
// One message per menu in the key channel, each with its own embed and
// (when needed) ◀ page ▶ buttons. Page state is kept in memory and survives
// the 60s refresh; existing keys keep working (no menu field = FiveM).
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

// Active first, then the ones the customer still has to start, then paused and expired.
function keyStatusRank(rec) {
  if (rec.banned) return 5;
  if (rec.paused) return 2;
  if (!rec.hwid) return 1;
  if (rec.expiresAt !== null && rec.expiresAt !== undefined && Date.now() > rec.expiresAt) return 3;
  return 0;
}

function keyLineText(key, rec) {
  let time;
  if (!rec.activatedAt) time = 'not started';
  else if (rec.expiresAt === null || rec.expiresAt === undefined) time = 'Lifetime';
  else time = formatRemaining(rec.expiresAt);

  const user = rec.username ? rec.username : '—';
  const plan = rec.plan || '?';
  return '`' + key + '` · ' + keyStatusLabel(rec) + ' · ' + plan + ' · ' + user + ' · ' + time;
}

function keyEntriesForMenu(keys, menuSlug) {
  return Object.entries(keys || {})
    // Revoked keys blijven verborgen in de lijst (alleen de telling telt ze niet).
    .filter(([, rec]) => keyMenuOf(rec) === menuSlug && !rec.banned)
    // Groeperen op status: active, not activated, paused, expired — daarna nieuwste eerst.
    .sort((a, b) => {
      const rank = keyStatusRank(a[1]) - keyStatusRank(b[1]);
      if (rank !== 0) return rank;
      return (b[1].createdAt || 0) - (a[1].createdAt || 0);
    });
}

function buildKeyOverviewPage(keys, menuSlug) {
  const menu = MENUS[menuSlug];
  const entries = keyEntriesForMenu(keys, menuSlug);
  const pages = Math.max(1, Math.ceil(entries.length / KEY_PAGE_SIZE));

  let page = keyOverviewPages[menuSlug] || 0;
  if (page < 0) page = 0;
  if (page > pages - 1) page = pages - 1;
  keyOverviewPages[menuSlug] = page;

  let active = 0, idle = 0, dead = 0;
  for (const [, rec] of entries) {
    const label = keyStatusLabel(rec);
    if (label.indexOf('🟢') !== -1) active++;
    else if (label.indexOf('🟡') !== -1) idle++;
    else dead++;
  }

  const shown = entries
    .slice(page * KEY_PAGE_SIZE, (page + 1) * KEY_PAGE_SIZE)
    .map(([k, rec]) => keyLineText(k, rec))
    .join('\n');

  const embed = new EmbedBuilder()
    .setTitle('🔑 ' + menu.title)
    .setColor(COLOR_LIGHT_BLUE)
    .setThumbnail(LOGO)
    .setDescription(shown || '*No keys generated yet.*')
    .addFields(
      { name: 'Total', value: String(entries.length), inline: true },
      { name: 'Active', value: String(active), inline: true },
      { name: 'Not activated', value: String(idle), inline: true },
      { name: 'Inactive', value: String(dead), inline: true }
    )
    .setFooter({ text: 'Zenith · page ' + (page + 1) + '/' + pages, iconURL: LOGO })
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
    const channel = await client.channels.fetch(KEY_OVERVIEW_CHANNEL_ID).catch(() => null);
    if (!channel) return;

    const data = await readGist();
    const keys = data.keys || {};
    const ids = data.keyOverviewMessageIds || {};

    // One-time cleanup of the old single overview message.
    if (!Object.keys(ids).length && data.keyOverviewMessageId) {
      const old = await channel.messages.fetch(data.keyOverviewMessageId).catch(() => null);
      if (old && old.author.id === client.user.id) await old.delete().catch(() => {});
    }

    for (const slug of Object.keys(MENUS)) {
      const view = buildKeyOverviewPage(keys, slug);
      let msg = null;
      if (ids[slug]) msg = await channel.messages.fetch(ids[slug]).catch(() => null);
      if (msg && msg.author.id === client.user.id) {
        await msg.edit({ embeds: [view.embed], components: view.components });
      } else {
        const newMsg = await channel.send({ embeds: [view.embed], components: view.components });
        await setKeyOverviewMessageId(slug, newMsg.id);
      }
    }
  } catch (e) { console.error('updateKeyOverview:', e.message); }
}

function startKeyOverviewInterval() { updateKeyOverview(); setInterval(updateKeyOverview, 180000); }

// ===== Product Paneel =====
function buildProductPanelEmbed(products) {
  const list = Object.entries(products);
  const embed = new EmbedBuilder()
    .setTitle('📦 Product Management')
    .setColor(COLOR_LIGHT_BLUE)
    .setThumbnail(LOGO)
    .setFooter({ text: 'Zenith', iconURL: LOGO })
    .setTimestamp();
  if (list.length === 0) {
    embed.setDescription('*No products configured yet.*\n\nUse the buttons below to add or remove products.');
  } else {
    const fields = list.map(([name, data]) => ({
      name: `📦 ${name}`,
      value: `> Role: <@&${data.roleId}>`,
      inline: false,
    }));
    embed.setDescription('All products and their linked roles:');
    embed.addFields(fields.slice(0, 25));
  }
  return embed;
}
function buildProductPanelRows() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('product_add').setLabel('Add Product').setEmoji('➕').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('product_remove').setLabel('Remove Product').setEmoji('🗑️').setStyle(ButtonStyle.Danger),
      // NIEUW: Rename knop
      new ButtonBuilder().setCustomId('product_rename').setLabel('Rename Product').setEmoji('✏️').setStyle(ButtonStyle.Primary)
    ),
  ];
}
async function setupProductPanel() {
  try {
    const channel = await client.channels.fetch(PRODUCT_PANEL_CHANNEL_ID).catch(() => null);
    if (!channel) return console.error('Product panel channel not found');
    const products = await getProducts();
    const embed = buildProductPanelEmbed(products);
    const rows = buildProductPanelRows();
    const messageId = await getProductPanelMessageId();
    if (messageId) {
      const existing = await channel.messages.fetch(messageId).catch(() => null);
      if (existing && existing.author.id === client.user.id) {
        await existing.edit({ embeds: [embed], components: rows });
        return;
      }
    }
    await clearBotMessages(channel);
    const msg = await channel.send({ embeds: [embed], components: rows });
    await setProductPanelMessageId(msg.id);
    console.log('Product panel placed');
  } catch (e) { console.error('setupProductPanel:', e.message); }
}
async function updateProductPanel() {
  try {
    const channel = await client.channels.fetch(PRODUCT_PANEL_CHANNEL_ID).catch(() => null);
    if (!channel) return;
    const messageId = await getProductPanelMessageId();
    if (!messageId) return setupProductPanel();
    const msg = await channel.messages.fetch(messageId).catch(() => null);
    if (!msg) return setupProductPanel();
    const products = await getProducts();
    await msg.edit({ embeds: [buildProductPanelEmbed(products)], components: buildProductPanelRows() });
  } catch (e) { console.error('updateProductPanel:', e.message); }
}

// ===== Payment Methods =====
const getPaymentMethodsMessageId = async () => (await readGist()).paymentMethodsMessageId;
async function setPaymentMethodsMessageId(id) { const d = await readGist(); d.paymentMethodsMessageId = id; await writeGist(d); }

async function setupPaymentMethods() {
  try {
    const channel = await client.channels.fetch(PAYMENT_METHODS_CHANNEL_ID).catch(() => null);
    if (!channel) return;
    const embed = new EmbedBuilder()
      .setTitle('Payment Methods')
      .setColor(COLOR_DARK)
      .setDescription(
        `→   ${PAYMENT_METHODS.ideal.emoji}  **(iDeal)**\n` +
        `→   ${PAYMENT_METHODS.tikkie.emoji}  **(Tikkie)**\n` +
        `→   ${PAYMENT_METHODS.paypal.emoji}  **(PayPal)**\n` +
        `→   ${PAYMENT_METHODS.crypto.emoji}  **(Cryptocurrencies, LTC) = 10% Off!**\n` +
        `→   ${PAYMENT_METHODS.bank.emoji}  **(Bank Transfer)**\n\n` +
        `-# Please share your suggestions for new payment methods we can add.`
      );
    const messageId = await getPaymentMethodsMessageId();
    if (messageId) {
      const msg = await channel.messages.fetch(messageId).catch(() => null);
      if (msg && msg.author.id === client.user.id) {
        await msg.edit({ embeds: [embed] });
        return;
      }
    }
    await clearBotMessages(channel);
    const newMsg = await channel.send({ embeds: [embed] });
    await setPaymentMethodsMessageId(newMsg.id);
  } catch (e) { console.error('setupPaymentMethods:', e.message); }
}

// ===== Rules + Verify =====
const getRulesMessageId = async () => (await readGist()).rulesMessageId;
async function setRulesMessageId(id) { const d = await readGist(); d.rulesMessageId = id; await writeGist(d); }

let lastVerifiedCount = 0;
let verifiedCountFetchedAt = 0;

async function getVerifiedCount() {
  const now = Date.now();
  // Full member chunks are gateway rate limited - reuse the cached count for 5 minutes.
  if (verifiedCountFetchedAt && now - verifiedCountFetchedAt < 5 * 60 * 1000) return lastVerifiedCount;
  verifiedCountFetchedAt = now;
  try {
    const guild = await client.guilds.fetch(GUILD_ID);
    let members = guild.members.cache;
    if (members.size <= 1) members = await guild.members.fetch();
    let count = 0;
    members.forEach(function (m) {
      if (!m.user.bot && m.roles.cache.has(VERIFY_ROLE_ID)) count++;
    });
    lastVerifiedCount = count;
    return count;
  } catch (e) {
    console.error('getVerifiedCount error:', e.message);
    return lastVerifiedCount;
  }
}

async function updateRulesMessage() {
  try {
    const channel = await client.channels.fetch(RULES_CHANNEL_ID).catch(() => null);
    if (!channel) return;
    const messageId = await getRulesMessageId();
    if (!messageId) return setupRules();
    const verifiedCount = await getVerifiedCount();
    const msg = await channel.messages.fetch(messageId).catch(() => null);
    if (!msg) return setupRules();
    const embed = new EmbedBuilder()
      .setAuthor({ name: 'Zenith RULES', iconURL: LOGO })
      .setColor(COLOR_DARK)
      .setDescription(`Welcome to Zenith. Please read the rules carefully before placing an order.\n\n${RULES_TEXT}`)
      .setFooter({ text: 'Zenith', iconURL: LOGO })
      .setThumbnail(LOGO)
      .setTimestamp();
    const row = rulesButton(verifiedCount);
    await msg.edit({ embeds: [embed], components: [row] });
  } catch (e) { console.error('updateRulesMessage:', e.message); }
}

async function setupRules() {
  try {
    const channel = await client.channels.fetch(RULES_CHANNEL_ID).catch(() => null);
    if (!channel) return console.error('Rules channel not found');
    await clearBotMessages(channel);
    const verifiedCount = await getVerifiedCount();
    const embed = new EmbedBuilder()
      .setAuthor({ name: 'Zenith RULES', iconURL: LOGO })
      .setColor(COLOR_DARK)
      .setDescription(`Welcome to Zenith. Please read the rules carefully before placing an order.\n\n${RULES_TEXT}`)
      .setFooter({ text: 'Zenith', iconURL: LOGO })
      .setThumbnail(LOGO)
      .setTimestamp();
    const row = rulesButton(verifiedCount);
    const newMsg = await channel.send({ embeds: [embed], components: [row] });
    await setRulesMessageId(newMsg.id);
    console.log('Rules message placed');
  } catch (e) { console.error('setupRules:', e.message); }
}

// ===== Giveaway =====
const getGiveaways = async () => (await readGist()).giveaways;
async function saveGiveaways(g) { const d = await readGist(); d.giveaways = g; await writeGist(d); }
const getLastGiveaways = async () => (await readGist()).laatsteGiveaways;
async function saveLastGiveaways(l) { const d = await readGist(); d.laatsteGiveaways = l; await writeGist(d); }

function buildGiveawayEmbed(g) {
  return new EmbedBuilder()
    .setTitle('🎉 Giveaway 🎉').setColor(COLOR_LIGHT_BLUE).setThumbnail(LOGO)
    .setDescription(`**Prize:** ${g.item}\n**Winners:** ${g.winners}\n**Ends:** <t:${Math.floor(g.eindTijd / 1000)}:R>\n\nReact with 🎉 to enter!`)
    .setFooter({ text: `Zenith • Hosted by ${g.hostTag || 'unknown'}`, iconURL: LOGO })
    .setTimestamp(g.gestart);
}
function buildGiveawayEndedEmbed(g, winners, isReroll = false) {
  const winnerText = winners.length > 0 ? winners.map(id => `<@${id}>`).join(', ') : 'No participants';
  return new EmbedBuilder()
    .setTitle(isReroll ? '🎉 Giveaway Rerolled 🎉' : '🎉 Giveaway Ended 🎉').setColor(COLOR_LIGHT_BLUE).setThumbnail(LOGO)
    .setDescription(`**Prize:** ${g.item}\n**${isReroll ? 'New winners' : 'Winners'}:** ${winnerText}\n\nCongratulations! 🎊`)
    .setFooter({ text: 'Zenith', iconURL: LOGO }).setTimestamp();
}
async function pickWinners(message, amount) {
  const reaction = message.reactions.cache.get('🎉');
  let participants = [];
  if (reaction) {
    const users = await reaction.users.fetch();
    participants = users.filter(u => !u.bot).map(u => u.id);
  }
  const winners = [];
  const pool = [...participants];
  const n = Math.min(amount, pool.length);
  for (let k = 0; k < n; k++) {
    const idx = Math.floor(Math.random() * pool.length);
    winners.push(pool.splice(idx, 1)[0]);
  }
  return { winners, totalParticipants: participants.length };
}
async function endGiveaway(messageId, channelId) {
  try {
    const giveaways = await getGiveaways();
    const g = giveaways[messageId];
    if (!g) return;
    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel) { delete giveaways[messageId]; await saveGiveaways(giveaways); return; }
    const msg = await channel.messages.fetch(messageId).catch(() => null);
    if (!msg) { delete giveaways[messageId]; await saveGiveaways(giveaways); return; }
    const { winners } = await pickWinners(msg, g.winners);
    await msg.edit({ embeds: [buildGiveawayEndedEmbed(g, winners, false)] }).catch(() => {});
    if (winners.length > 0) {
      await channel.send({ content: `🎉 Congratulations ${winners.map(id => `<@${id}>`).join(', ')}! You won **${g.item}**!` }).catch(() => {});
      for (const id of winners) {
        try {
          const user = await client.users.fetch(id);
          await user.send({ embeds: [new EmbedBuilder()
            .setTitle('🎉 You won a giveaway!').setColor(COLOR_LIGHT_BLUE).setThumbnail(LOGO)
            .setDescription(`Congratulations! You won **${g.item}** in the **Zenith** giveaway!`)
            .setFooter({ text: 'Zenith', iconURL: LOGO }).setTimestamp()] });
        } catch (e) {}
      }
    } else {
      await channel.send({ content: `😢 No one entered the giveaway for **${g.item}**.` }).catch(() => {});
    }
    const last = await getLastGiveaways();
    last[channelId] = { messageId, item: g.item, winners: g.winners, kanaalId: channelId, geeindigd: Date.now() };
    await saveLastGiveaways(last);
    delete giveaways[messageId];
    await saveGiveaways(giveaways);
  } catch (e) { console.error('endGiveaway:', e.message); }
}
async function restoreGiveaways() {
  try {
    const giveaways = await getGiveaways();
    const now = Date.now();
    for (const [messageId, g] of Object.entries(giveaways)) {
      const left = g.eindTijd - now;
      if (left <= 0) await endGiveaway(messageId, g.kanaalId);
      else setTimeout(() => endGiveaway(messageId, g.kanaalId), left);
    }
  } catch (e) { console.error('restoreGiveaways:', e.message); }
}

// ===== Transcript =====
function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function renderContent(content, mentions) {
  if (!content) return '';
  let html = escapeHtml(content);
  if (mentions?.users) for (const [id, u] of mentions.users)
    html = html.replace(new RegExp(`&lt;@!?${id}&gt;`, 'g'), `<span class="mention">@${escapeHtml(u.username)}</span>`);
  if (mentions?.roles) for (const [id, r] of mentions.roles)
    html = html.replace(new RegExp(`&lt;@&amp;${id}&gt;`, 'g'), `<span class="mention">@${escapeHtml(r.name)}</span>`);
  if (mentions?.channels) for (const [id, c] of mentions.channels)
    html = html.replace(new RegExp(`&lt;#${id}&gt;`, 'g'), `<span class="mention">#${escapeHtml(c.name)}</span>`);
  html = html.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank">$1</a>');
  html = html.replace(/```([\s\S]*?)```/g, '<pre class="codeblock">$1</pre>');
  html = html.replace(/`([^`]+)`/g, '<code class="inline">$1</code>');
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
  html = html.replace(/\n/g, '<br>');
  return html;
}
function renderEmbed(e) {
  const color = '#8B0000';
  let fields = '';
  if (e.fields?.length) {
    fields = `<div class="embed-fields">${e.fields.map(f =>
      `<div class="embed-field" style="grid-column: span ${f.inline ? 1 : 2}">
        <div class="embed-field-name">${escapeHtml(f.name)}</div>
        <div class="embed-field-value">${renderContent(f.value)}</div>
      </div>`
    ).join('')}</div>`;
  }
  return `<div class="embed" style="border-left:4px solid ${color}">
    <div class="embed-grid">
      <div class="embed-main">
        ${e.author ? `<div class="embed-author">${e.author.iconURL ? `<img src="${e.author.iconURL}" class="embed-author-icon">` : ''}${escapeHtml(e.author.name)}</div>` : ''}
        ${e.title ? `<div class="embed-title">${escapeHtml(e.title)}</div>` : ''}
        ${e.description ? `<div class="embed-desc">${renderContent(e.description)}</div>` : ''}
        ${fields}
        ${e.footer ? `<div class="embed-footer">${e.footer.iconURL ? `<img src="${e.footer.iconURL}" class="embed-footer-icon">` : ''}${escapeHtml(e.footer.text)}</div>` : ''}
      </div>
      ${e.thumbnail ? `<img src="${e.thumbnail.url}" class="embed-thumb">` : ''}
    </div>
    ${e.image ? `<img src="${e.image.url}" class="embed-image">` : ''}
  </div>`;
}
function renderAttachments(attachments) {
  if (!attachments?.size) return '';
  return [...attachments.values()].map(a => {
    const isImage = a.contentType && a.contentType.startsWith('image/');
    if (isImage) return `<div class="attachment-image"><a href="${a.url}" target="_blank"><img src="${a.url}" alt="${escapeHtml(a.name)}"></a></div>`;
    return `<div class="attachment"><a href="${a.url}" target="_blank">📎 ${escapeHtml(a.name)}</a></div>`;
  }).join('');
}
async function makeTranscript(channel) {
  let allMessages = [], lastId = null, searching = true;
  while (searching) {
    const options = { limit: 100 };
    if (lastId) options.before = lastId;
    const messages = await channel.messages.fetch(options);
    if (!messages.size) break;
    allMessages.push(...messages.values());
    lastId = messages.last().id;
    if (messages.size < 100) searching = false;
  }
  allMessages.sort((a, b) => a.createdTimestamp - b.createdTimestamp);
  const messagesHtml = allMessages.map(m => {
    const avatar = m.author.displayAvatarURL({ extension: 'png', size: 64 });
    const time = new Date(m.createdTimestamp).toLocaleString('en-US', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const botBadge = m.author.bot ? '<span class="bot-badge">BOT</span>' : '';
    return `<div class="message">
      <img class="avatar" src="${avatar}">
      <div class="message-body">
        <div class="message-header">
          <span class="username">${escapeHtml(m.author.username)}</span>${botBadge}
          <span class="timestamp">${time}</span>
        </div>
        ${m.content ? `<div class="message-content">${renderContent(m.content, m.mentions)}</div>` : ''}
        ${m.embeds?.length ? m.embeds.map(renderEmbed).join('') : ''}
        ${renderAttachments(m.attachments)}
      </div>
    </div>`;
  }).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Transcript - #${escapeHtml(channel.name)}</title>
<style>
* { box-sizing: border-box; }
body { margin: 0; background: #313338; color: #dbdee1; font-family: 'gg sans', 'Whitney', Arial, sans-serif; font-size: 16px; line-height: 1.375; }
.header { background: #2b2d31; padding: 16px 20px; border-bottom: 1px solid #1e1f22; position: sticky; top: 0; z-index: 10; }
.header h1 { margin: 0; font-size: 18px; color: #f2f3f5; }
.header .meta { color: #949ba4; font-size: 13px; margin-top: 4px; }
.chat { padding: 20px 0; }
.message { display: flex; padding: 4px 20px; margin-top: 16px; }
.message:hover { background: #2e3035; }
.avatar { width: 40px; height: 40px; border-radius: 50%; margin-right: 16px; flex-shrink: 0; }
.message-body { flex: 1; min-width: 0; }
.message-header { display: flex; align-items: center; gap: 8px; margin-bottom: 2px; }
.username { font-weight: 500; font-size: 16px; color: #fff; }
.bot-badge { background: #8B0000; color: #fff; font-size: 10px; font-weight: 600; padding: 1px 4px; border-radius: 3px; }
.timestamp { color: #949ba4; font-size: 12px; }
.message-content { color: #dbdee1; word-wrap: break-word; white-space: pre-wrap; }
.message-content a { color: #00a8fc; text-decoration: none; }
.mention { background: #3c4270; color: #c9cdfb; padding: 0 2px; border-radius: 3px; font-weight: 500; }
.inline { background: #2b2d31; padding: 1px 4px; border-radius: 3px; font-family: monospace; font-size: 14px; }
.codeblock { background: #2b2d31; padding: 8px 12px; border-radius: 4px; font-family: monospace; font-size: 14px; overflow-x: auto; margin: 4px 0; white-space: pre-wrap; }
.embed { background: #2b2d31; border-radius: 4px; padding: 12px 16px; margin-top: 8px; max-width: 520px; }
.embed-grid { display: flex; gap: 12px; }
.embed-main { flex: 1; min-width: 0; }
.embed-author { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600; color: #f2f3f5; margin-bottom: 4px; }
.embed-author-icon { width: 24px; height: 24px; border-radius: 50%; }
.embed-title { font-size: 16px; font-weight: 600; color: #f2f3f5; margin-bottom: 4px; }
.embed-desc { font-size: 14px; color: #dbdee1; margin-bottom: 8px; }
.embed-fields { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; }
.embed-field-name { font-size: 14px; font-weight: 600; color: #f2f3f5; margin-bottom: 2px; }
.embed-field-value { font-size: 14px; color: #dbdee1; }
.embed-thumb { width: 80px; height: 80px; border-radius: 4px; flex-shrink: 0; object-fit: cover; }
.embed-image { max-width: 100%; border-radius: 4px; margin-top: 8px; }
.embed-footer { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #949ba4; margin-top: 8px; }
.embed-footer-icon { width: 20px; height: 20px; border-radius: 50%; }
.attachment { margin-top: 6px; font-size: 14px; }
.attachment a { color: #00a8fc; text-decoration: none; }
.attachment-image { margin-top: 8px; }
.attachment-image img { max-width: 400px; max-height: 300px; border-radius: 4px; }
</style></head><body>
<div class="header"><h1>Transcript: #${escapeHtml(channel.name)}</h1><div class="meta">${allMessages.length} messages • ${new Date().toLocaleString('en-US')}</div></div>
<div class="chat">${messagesHtml}</div>
</body></html>`;
  return { html, messageCount: allMessages.length };
}

// ===== Close ticket =====
async function closeTicket(channel, closerId) {
  const tickets = await getTickets();
  const ticket = tickets[channel.id];
  if (!ticket) return { ok: false, reason: 'Not an active ticket.' };
  try {
    const { html, messageCount } = await makeTranscript(channel);
    const attachment = new AttachmentBuilder(Buffer.from(html, 'utf-8'), { name: `transcript-${channel.name}.html` });
    const transcriptChannel = await client.channels.fetch(TICKET_TRANSCRIPT_CHANNEL_ID);
    const cat = TICKET_CATEGORIES[ticket.categorie];
    const transcriptEmbed = new EmbedBuilder()
      .setTitle('Ticket Transcript').setColor(COLOR_LIGHT_BLUE).setThumbnail(LOGO)
      .addFields(
        { name: 'Channel', value: `#${channel.name}`, inline: true },
        { name: 'Customer', value: `<@${ticket.userId}>`, inline: true },
        { name: 'Closed by', value: `<@${closerId}>`, inline: true },
        { name: 'Category', value: cat ? cat.name : 'Unknown', inline: true },
        { name: 'Messages', value: `${messageCount}`, inline: true }
      ).setFooter({ text: 'Zenith', iconURL: LOGO }).setTimestamp();
    await transcriptChannel.send({ embeds: [transcriptEmbed], files: [attachment] });
  } catch (e) { console.error('transcript:', e.message); }
  await removeTicket(channel.id);
  setTimeout(async () => { try { await channel.delete('Ticket closed'); } catch (e) {} }, 5000);
  return { ok: true };
}

// ===== Pricing =====
async function setupPricing() {
  try {
    const channel = await client.channels.fetch(PRICING_CHANNEL_ID);
    if (!channel) return;
    await clearBotMessages(channel);
    const embed = new EmbedBuilder()
      .setTitle('Zenith Custom Bypass').setColor(COLOR_LIGHT_BLUE).setThumbnail(LOGO)
      .setDescription('> Premium external cheat with advanced bypass.\n> ⚡ Fast delivery • 🔒 Safe • 🕐 24/7 Support')
      .addFields(
        { name: '💰 Pricing', value: '```\n1 Week    →  €5.00\n1 Month   →  €10.00\nLifetime  →  €30.00\n```', inline: false },
        { name: '🛡️ Product', value: '> • External Cheat\n> • Advanced bypass\n> • Daily Updates\n> • Easy to use interface\n> • 24/7 Support', inline: false },
        { name: '👥 Group Deals', value: '```\nDuo    →  €17.50 per person\nTrio   →  €12.50 per person\nSquad  →  €10 per person\n```', inline: false }
      )
      .setFooter({ text: 'Zenith', iconURL: LOGO });
    await channel.send({ embeds: [embed] });
  } catch (e) { console.error('setupPricing:', e.message); }
}

// ===== Rob Run pricing =====
async function setupRRPriceList() {
  try {
    const channel = await client.channels.fetch(RR_PRICING_CHANNEL_ID).catch(() => null);
    if (!channel) return;

    const embed = new EmbedBuilder()
      .setTitle('Zenith Rob Run External')
      .setColor(COLOR_LIGHT_BLUE)
      .setThumbnail(LOGO)
      .addFields(
        { name: '💰 Pricing', value: '```\n1 Month   →  €5.0\nLifetime  →  €10.-\n```', inline: false }
      )
      .setFooter({ text: 'Zenith', iconURL: LOGO });

    const messageId = (await readGist()).rrPricingMessageId;
    if (messageId) {
      const msg = await channel.messages.fetch(messageId).catch(() => null);
      if (msg && msg.author.id === client.user.id) {
        await msg.edit({ embeds: [embed] });
        return;
      }
    }
    await clearBotMessages(channel);
    const newMsg = await channel.send({ embeds: [embed] });
    const d = await readGist();
    d.rrPricingMessageId = newMsg.id;
    await writeGist(d);
  } catch (e) { console.error('setupRRPriceList:', e.message); }
}

// ===== Retrac pricing =====
async function setupRetracPriceList() {
  try {
    const channel = await client.channels.fetch(RETRAC_PRICING_CHANNEL_ID).catch(() => null);
    if (!channel) return;

    const embed = new EmbedBuilder()
      .setTitle('Zenith Retrac External')
      .setColor(COLOR_LIGHT_BLUE)
      .setThumbnail(LOGO)
      .addFields(
        { name: '💰 Pricing', value: '```\n1 Month   →  €7.50\nLifetime  →  €15.-\n```', inline: false }
      )
      .setFooter({ text: 'Zenith', iconURL: LOGO });

    const messageId = (await readGist()).retracPricingMessageId;
    if (messageId) {
      const msg = await channel.messages.fetch(messageId).catch(() => null);
      if (msg && msg.author.id === client.user.id) {
        await msg.edit({ embeds: [embed] });
        return;
      }
    }
    await clearBotMessages(channel);
    const newMsg = await channel.send({ embeds: [embed] });
    const d = await readGist();
    d.retracPricingMessageId = newMsg.id;
    await writeGist(d);
  } catch (e) { console.error('setupRetracPriceList:', e.message); }
}

// ===== CS2 pricing =====
async function setupCS2PriceList() {
  try {
    const channel = await client.channels.fetch(CS2_PRICING_CHANNEL_ID).catch(() => null);
    if (!channel) return;

    const embed = new EmbedBuilder()
      .setTitle('Zenith CS2')
      .setColor(COLOR_LIGHT_BLUE)
      .setThumbnail(LOGO)
      .addFields(
        { name: '💰 Pricing', value: '```\n1 Month   →  €5.00\nLifetime  →  €10.-\n```', inline: false }
      )
      .setFooter({ text: 'Zenith', iconURL: LOGO });

    const messageId = (await readGist()).cs2PricingMessageId;
    if (messageId) {
      const msg = await channel.messages.fetch(messageId).catch(() => null);
      if (msg && msg.author.id === client.user.id) {
        await msg.edit({ embeds: [embed] });
        return;
      }
    }
    await clearBotMessages(channel);
    const newMsg = await channel.send({ embeds: [embed] });
    const d = await readGist();
    d.cs2PricingMessageId = newMsg.id;
    await writeGist(d);
  } catch (e) { console.error('setupCS2PriceList:', e.message); }
}

// ===== Zenith Spoofer pricing =====
async function setupSpooferPriceList() {
  try {
    const channel = await client.channels.fetch(SPOOFER_PRICING_CHANNEL_ID).catch(() => null);
    if (!channel) return;

    const embed = new EmbedBuilder()
      .setTitle('Zenith Spoofer')
      .setColor(COLOR_LIGHT_BLUE)
      .setThumbnail(LOGO)
      .setDescription('> perm spoofer spoof on every game like fortnite, robrun etc!')
      .addFields(
        { name: '💰 Pricing', value: '```\n1 Month   →  €10.00\nLifetime  →  €20.-\n```', inline: false }
      )
      .setFooter({ text: 'Zenith', iconURL: LOGO });

    const messageId = (await readGist()).spooferPricingMessageId;
    if (messageId) {
      const msg = await channel.messages.fetch(messageId).catch(() => null);
      if (msg && msg.author.id === client.user.id) {
        await msg.edit({ embeds: [embed] });
        return;
      }
    }
    await clearBotMessages(channel);
    const newMsg = await channel.send({ embeds: [embed] });
    const d = await readGist();
    d.spooferPricingMessageId = newMsg.id;
    await writeGist(d);
  } catch (e) { console.error('setupSpooferPriceList:', e.message); }
}

// ===== Ticket panel =====
async function setupTicketPanel() {
  try {
    const channel = await client.channels.fetch(TICKET_PANEL_CHANNEL_ID);
    if (!channel) return;
    await clearBotMessages(channel);
    const embed = new EmbedBuilder()
      .setTitle('Tickets').setColor(COLOR_LIGHT_BLUE)
      .setDescription('Choose a category below to open a ticket.\n\n> ⚡ Fast delivery\n> 🔒 Safe & reliable\n> 🕐 24/7 Support')
      .setThumbnail(LOGO).setFooter({ text: 'Zenith', iconURL: LOGO });
    const menu = new StringSelectMenuBuilder()
      .setCustomId('ticket_category_select').setPlaceholder('Category...')
      .addOptions([
        { label: 'Support', value: 'support', emoji: '🎫' },
        { label: 'Purchase', value: 'purchase', emoji: '🛒' },
        { label: 'Bug', value: 'bug', emoji: '⚠️' },
        // HWID Reset optie in ticket paneel
        { label: 'HWID Reset', value: 'hwidreset', emoji: '🔄' },
      ]);
    const row = new ActionRowBuilder().addComponents(menu);
    await channel.send({ embeds: [embed], components: [row] });
  } catch (e) { console.error('setupTicketPanel:', e.message); }
}

// ===== Ticket storage =====
const getTickets = async () => (await readGist()).tickets;
async function saveTickets(t) { const d = await readGist(); d.tickets = t; await writeGist(d); }
async function addTicket(channelId, userId, categoryKey, extra = {}) {
  const t = await getTickets();
  t[channelId] = { userId, categorie: categoryKey, gestart: Date.now(), extraUsers: [], ...extra };
  await saveTickets(t);
}
async function removeTicket(channelId) {
  const t = await getTickets();
  delete t[channelId];
  await saveTickets(t);
}
const getNotLegitTickets = async () => (await readGist()).notlegitTickets;
async function saveNotLegitTickets(n) { const d = await readGist(); d.notlegitTickets = n; await writeGist(d); }
async function setNotLegitStatus(channelId, status) {
  const n = await getNotLegitTickets();
  if (n[channelId]) { n[channelId].status = status; n[channelId].updatedAt = Date.now(); await saveNotLegitTickets(n); }
}

// ===== HWID reset verzoeken =====
const getHwidResetRequests = async () => (await readGist()).hwidResetRequests || [];
async function saveHwidResetRequests(list) { const d = await readGist(); d.hwidResetRequests = list; await writeGist(d); }
async function addHwidResetRequest(entry) {
  const list = await getHwidResetRequests();
  list.push(entry);
  if (list.length > 500) list.splice(0, list.length - 500);
  await saveHwidResetRequests(list);
}

// ===== Helpers =====
function stars(n) { return '⭐'.repeat(n) + '☆'.repeat(5 - n); }
function notLegitReviewRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('notlegit_positive').setLabel('Positive').setEmoji('✅').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('notlegit_false').setLabel('False').setEmoji('❌').setStyle(ButtonStyle.Danger)
  );
}

// ===== Create ticket helper =====
async function createTicket(guild, user, categoryKey, extraData = {}) {
  const cat = TICKET_CATEGORIES[categoryKey];
  if (!cat) throw new Error('Unknown category');
  const tickets = await getTickets();
  if (Object.values(tickets).find(t => t.userId === user.id)) throw new Error('You already have an open ticket.');

  const channelName = `${cat.prefix}-${user.username}`.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 90);
  const ticketChannel = await guild.channels.create({
    name: channelName, type: ChannelType.GuildText, parent: cat.categoryId,
    permissionOverwrites: [
      { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
      { id: user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] },
      { id: TICKET_SUPPORT_ROLE_ID, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages] },
      { id: TICKET_TAG_ROLE_ID, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] },
      { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ReadMessageHistory] },
    ],
    topic: `Ticket from ${user.tag} — ${cat.name}`,
  });

  await addTicket(ticketChannel.id, user.id, categoryKey, extraData);

  const embed = new EmbedBuilder()
    .setTitle(cat.name).setColor(cat.color)
    .setDescription(categoryKey === 'hwidreset'
      ? `<@${user.id}> requested an HWID reset. Staff: run \`/keyreset <key>\` in this ticket.`
      : `<@${user.id}> — describe your question below.`)
    .setFooter({ text: 'Zenith', iconURL: LOGO }).setTimestamp();

  if (extraData.hwidKey) {
    embed.addFields({ name: 'License key', value: '`' + extraData.hwidKey + '`', inline: false });
  }
  if (extraData.productName) {
    embed.addFields(
      { name: 'Product', value: extraData.productName, inline: true },
      { name: 'Plan', value: extraData.plan || '?', inline: true },
      { name: 'Payment', value: extraData.paymentName || '?', inline: true }
    );
  }
  if (extraData.question) {
    embed.addFields({ name: 'Question', value: extraData.question, inline: false });
  }

  // Sluitknop; voor HWID-resets voert staff /keyreset in dit ticket uit.
  const closeRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ticket_close').setLabel('Close').setEmoji('🔒').setStyle(ButtonStyle.Danger)
  );
  await ticketChannel.send({ content: `<@${user.id}> <@&${TICKET_TAG_ROLE_ID}>`, embeds: [embed], components: [closeRow] });
  return ticketChannel;
}

// ===== Command logging =====
// Every slash command is recorded here, including denied ones. Keys in options are masked.
const COMMAND_LOG_CHANNEL_ID = process.env.COMMAND_LOG_CHANNEL_ID || '1583226759912886385';

function commandOptionsText(i) {
  try {
    const data = (i.options && i.options.data) || [];
    if (!data.length) return 'none';
    return data.map(opt => {
      let value = opt.value;
      if (opt.user) value = '@' + opt.user.username;
      else if (opt.channel) value = '#' + opt.channel.name;
      else if (opt.role) value = '@' + opt.role.name;
      return '`' + opt.name + '`: ' + String(value);
    }).join(' · ');
  } catch (e) { return 'n/a'; }
}

async function logCommand(i) {
  try {
    const channel = await client.channels.fetch(COMMAND_LOG_CHANNEL_ID).catch(function () { return null; });
    if (!channel || !channel.isTextBased()) return;
    const embed = new EmbedBuilder()
      .setTitle('⌨️ Command used')
      .setColor(COLOR_LIGHT_BLUE)
      .addFields(
        { name: 'Command', value: '`/' + i.commandName + '`', inline: true },
        { name: 'User', value: '<@' + i.user.id + '> · ' + i.user.username, inline: true },
        { name: 'Options', value: commandOptionsText(i).slice(0, 1024) || 'none', inline: false },
        { name: 'Channel', value: i.channelId ? '<#' + i.channelId + '>' : 'DM', inline: true },
        { name: 'Server', value: i.guild ? i.guild.name : 'DM', inline: true }
      )
      .setFooter({ text: 'Zenith · ' + i.user.id, iconURL: LOGO })
      .setTimestamp();
    await channel.send({ embeds: [embed] });
  } catch (e) { console.error('logCommand:', e && e.message); }
}

// ===== Interaction handler =====
client.on('interactionCreate', async (i) => {
  if (i.isAutocomplete()) {
    try {
      const focused = String(i.options.getFocused() || '').toLowerCase();
      const products = await getProducts();
      const filtered = Object.keys(products)
        .filter(p => p.toLowerCase().includes(focused))
        .slice(0, 25)
        .map(p => ({ name: p, value: p }));
      await i.respond(filtered);
    } catch (e) { try { await i.respond([]); } catch (_) {} }
    return;
  }

  if (i.isChatInputCommand()) logCommand(i).catch(function () {});

  // ===== /namechange =====
  if (i.isChatInputCommand() && i.commandName === 'namechange') {
    await i.deferReply({ ephemeral: true });
    const key = keyApi.normalizeKey(i.options.getString('key'));
    const name = String(i.options.getString('name') || '').trim().slice(0, 64);
    if (!name) return i.editReply({ content: '⚠️ Name cannot be empty.' });
    try {
      const d = await readGist();
      if (!d.keys || !d.keys[key]) return i.editReply({ content: '⚠️ Unknown key.' });
      d.keys[key].username = name;
      await writeGist(d);
      await i.editReply({ content: '✅ Name saved for `' + key + '`: **' + name + '**. It will show when the loader opens.' });
    } catch (e) { await i.editReply({ content: '❌ Error: ' + e.message }); }
    return;
  }

  // ===== /info — full history lookup by user or key =====
  if (i.isChatInputCommand() && i.commandName === 'info') {
    if (!KEY_ADMIN_IDS.has(i.user.id) && !(i.member && i.member.roles.cache.has(SPOOFER_SUPPORT_ROLE_ID))) {
      return i.reply({ content: '❌ You are not allowed to use this command.', ephemeral: true });
    }
    await i.deferReply({ ephemeral: true });
    try {
      const data = await readGist();
      const allKeys = data.keys || {};
      const allPurchases = data.purchases || [];
      const targetUser = i.options.getUser('user');
      const rawKey = i.options.getString('key');

      if (!targetUser && !rawKey) {
        return i.editReply({ content: '⚠️ Geef een user of key op.' });
      }

      // If a key is given, find the user linked to it and show everything.
      let lookupUserId = targetUser ? targetUser.id : null;
      let lookupKey = rawKey ? keyApi.normalizeKey(rawKey) : null;

      // Build the response embeds.
      const embeds = [];

      // --- KEY LOOKUP ---
      if (lookupKey) {
        const rec = allKeys[lookupKey];
        if (!rec) {
          return i.editReply({ content: '⚠️ Key `' + lookupKey + '` not found.' });
        }
        const menu = MENUS[keyMenuOf(rec)];
        embeds.push(new EmbedBuilder()
          .setTitle('🔑 Key Info: ' + lookupKey)
          .setColor(0x8B0000)
          .addFields(
            { name: 'Status', value: keyStatusOf(rec), inline: true },
            { name: 'Product', value: menu ? menu.name : 'FiveM', inline: true },
            { name: 'Plan', value: rec.plan || '?', inline: true },
            { name: 'Username', value: rec.username || '-', inline: true },
            { name: 'HWID', value: '`' + maskHwid(rec.hwid) + '`', inline: true },
            { name: 'HWID resets', value: String(rec.hwidResets || 0), inline: true },
            { name: 'Created', value: formatStamp(rec.createdAt), inline: true },
            { name: 'Created by', value: rec.createdBy ? '<@' + rec.createdBy + '>' : '-', inline: true },
            { name: 'Activated', value: rec.activatedAt ? formatStamp(rec.activatedAt) : 'not activated', inline: true },
            { name: 'Expires', value: rec.activatedAt ? formatStamp(rec.expiresAt) : 'starts on activation', inline: true },
            { name: 'Last seen', value: rec.lastSeen ? formatStamp(rec.lastSeen) : 'never', inline: true },
            { name: 'Note', value: rec.note || '-', inline: true },
          )
          .setFooter({ text: 'Zenith', iconURL: LOGO })
          .setTimestamp()
        );

        // Find the user who bought this key (from purchases).
        if (!lookupUserId) {
          const purchase = allPurchases.find(function (p) { return p.key === lookupKey; });
          if (purchase) lookupUserId = purchase.userId;
          // Also check if key's createdBy matches a user with other keys.
        }
      }

      // --- USER LOOKUP (all keys + all purchases) ---
      if (lookupUserId) {
        // All keys for this user (by username match via purchases, or createdBy for admins).
        const userPurchases = allPurchases.filter(function (p) { return p.userId === lookupUserId; });

        // Find all keys linked to this user: through purchases, or keys where username matches.
        const userKeySet = new Set();
        for (const p of userPurchases) {
          if (p.key) userKeySet.add(p.key);
        }
        // Also search keys where the HWID was bound by this user (createdBy or username).
        for (const [k, rec] of Object.entries(allKeys)) {
          // Check if any purchase links this key to the user.
          if (userKeySet.has(k)) continue;
          // Check if the createdBy is for this user (admin generated for them).
          const matchPurchase = allPurchases.find(function (p) { return p.key === k && p.userId === lookupUserId; });
          if (matchPurchase) userKeySet.add(k);
        }

        // Purchase history embed.
        if (userPurchases.length > 0) {
          const purchaseLines = userPurchases.map(function (p) {
            const remaining = formatRemaining(p.eindTijd === undefined ? null : p.eindTijd);
            const keyStr = p.key ? '`' + p.key + '`' : 'no key';
            return '**' + (p.productName || '?') + '** — ' + (p.plan || '?') + ' — ' + remaining + '\n' + keyStr;
          });

          const purchaseEmbed = new EmbedBuilder()
            .setTitle('🛒 Purchase History — <@' + lookupUserId + '>')
            .setColor(0x8B0000)
            .setDescription(purchaseLines.join('\n\n').slice(0, 4000) || '*No purchases.*')
            .addFields({ name: 'Total purchases', value: String(userPurchases.length), inline: true })
            .setFooter({ text: 'Zenith', iconURL: LOGO })
            .setTimestamp();
          embeds.push(purchaseEmbed);
        }

        // All keys embed (may include keys not in current purchases — expired/removed).
        const allUserKeys = [];
        for (const [k, rec] of Object.entries(allKeys)) {
          if (userKeySet.has(k)) allUserKeys.push([k, rec]);
        }

        if (allUserKeys.length > 0) {
          const keyLines = allUserKeys.map(function (entry) {
            const k = entry[0];
            const rec = entry[1];
            const menu = MENUS[keyMenuOf(rec)];
            const status = keyStatusOf(rec);
            let time;
            if (!rec.activatedAt) time = 'not started';
            else if (rec.expiresAt === null || rec.expiresAt === undefined) time = 'Lifetime';
            else time = formatRemaining(rec.expiresAt);
            return '`' + k + '`\n' + (menu ? menu.name : 'FiveM') + ' · ' + status + ' · ' + (rec.plan || '?') + ' · ' + time;
          });

          const keysEmbed = new EmbedBuilder()
            .setTitle('🔑 All Keys — <@' + lookupUserId + '>')
            .setColor(0x8B0000)
            .setDescription(keyLines.join('\n\n').slice(0, 4000) || '*No keys.*')
            .addFields({ name: 'Total keys', value: String(allUserKeys.length), inline: true })
            .setFooter({ text: 'Zenith', iconURL: LOGO })
            .setTimestamp();
          embeds.push(keysEmbed);
        }

        if (embeds.length === 0 || (embeds.length === 1 && lookupKey)) {
          embeds.push(new EmbedBuilder()
            .setTitle('ℹ️ User Info — <@' + lookupUserId + '>')
            .setColor(0x8B0000)
            .setDescription('No keys or purchases found for this user.')
            .setFooter({ text: 'Zenith', iconURL: LOGO })
            .setTimestamp()
          );
        }
      }

      await i.editReply({ embeds: embeds.slice(0, 10) });
    } catch (e) {
      console.error('/info error:', e.message);
      await i.editReply({ content: '❌ Error: ' + e.message });
    }
    return;
  }

  // ===== License keys =====
  if (await keyApi.handleInteraction(i)) {
    // Refresh the key overview right away after an admin key command.
    if (['fivemgen', 'rrgen', 'retracgen', 'cs2gen', 'premgen', 'spoofergen', 'fivemv2gen', 'keyreset', 'keyrevoke', 'pause', 'extend', 'shorten'].indexOf(i.commandName) !== -1) {
      updateKeyOverview().catch(() => {});
    }
    return;
  }

  // ===== /purchase =====
  if (i.isChatInputCommand() && i.commandName === 'purchase') {
    if (!i.member.roles.cache.has(PURCHASE_ROLE_ID)) return i.reply({ content: `You need the <@&${PURCHASE_ROLE_ID}> role.`, ephemeral: true });
    await i.deferReply();
    const targetUser = i.options.getUser('user');
    const productName = i.options.getString('product');
    const plan = i.options.getString('plan');
    const key = i.options.getString('key');

    const products = await getProducts();
    const productData = products[productName];
    if (!productData) return i.editReply({ content: `⚠️ Product **${productName}** not found. Add it in <#${PRODUCT_PANEL_CHANNEL_ID}>.` });
    if (plan === '1 week' && hasLimitedPlans(productName)) {
      const label = isRetracProduct(productName) ? 'Retrac'
        : isCs2Product(productName) ? 'CS2' : 'Rob Run';
      return i.editReply({ content: '⚠️ ' + label + ' heeft alleen **1 month** en **lifetime**.' });
    }

    const duration = planDurationMs(plan);
    if (duration === undefined) return i.editReply({ content: 'Unknown plan.' });

    try {
      const guild = await client.guilds.fetch(GUILD_ID);
      const member = await guild.members.fetch(targetUser.id);
      const roleId = productData.roleId;
      if (roleId) await member.roles.add(roleId, `Purchase: ${productName} (${plan})`).catch(() => {});
      await member.roles.add(CUSTOMER_ROLE_ID, `Purchase: ${productName} (${plan})`).catch(() => {});
      // Make the delivered key usable by the auth API (HWID binds on first login).
      await keyApi.registerKey(key, plan, i.user.id).catch(() => {});
      const { endTime } = await addPurchase(targetUser.id, productName, plan, key, roleId);
      await updateOverview();
      const planText = plan === 'lifetime' ? 'Lifetime' : plan;
      const embed = new EmbedBuilder()
        .setTitle('Purchase Completed').setColor(COLOR_LIGHT_BLUE).setThumbnail(LOGO)
        .setDescription(`Thanks for your purchase, <@${targetUser.id}>!\n\nYour plan is active and your key is shown below.`)
        .addFields(
          { name: 'Customer', value: `<@${targetUser.id}>`, inline: true },
          { name: 'Product', value: productName, inline: true },
          { name: 'Plan', value: planText, inline: true },
          { name: 'Duration', value: formatDuration(duration), inline: true },
          { name: 'Product Role', value: roleId ? `<@&${roleId}>` : 'None', inline: true },
          { name: 'Customer Role', value: `<@&${CUSTOMER_ROLE_ID}>`, inline: true },
          { name: 'Key', value: `\`\`\`${key}\`\`\``, inline: false },
          { name: 'Expires', value: endTime === null ? 'Never (Lifetime)' : `<t:${Math.floor(endTime/1000)}:F> (<t:${Math.floor(endTime/1000)}:R>)`, inline: false }
        )
        .setFooter({ text: 'Zenith', iconURL: LOGO }).setTimestamp();
      await i.editReply({ embeds: [embed] });
      try {
        const dmEmbed = new EmbedBuilder()
          .setTitle('Thank you for your purchase!').setColor(COLOR_LIGHT_BLUE).setThumbnail(LOGO)
          .setDescription(`Hey <@${targetUser.id}>,\n\nThanks for purchasing the **${planText} Plan** for **${productName}**!\n\nHere is your key:\n\`\`\`${key}\`\`\`\nKeep it safe! 💙`)
          .setFooter({ text: 'Zenith', iconURL: LOGO }).setTimestamp();
        await targetUser.send({ embeds: [dmEmbed] });
      } catch (e) {}
    } catch (e) { await i.editReply({ content: `Error: ${e.message}` }); }
    return;
  }

  // ===== /delivered =====
  if (i.isChatInputCommand() && i.commandName === 'delivered') {
    if (!i.member.roles.cache.has(TICKET_SUPPORT_ROLE_ID)) return i.reply({ content: `You need the <@&${TICKET_SUPPORT_ROLE_ID}> role.`, ephemeral: true });
    const tickets = await getTickets();
    const ticket = tickets[i.channelId];
    if (!ticket) return i.reply({ content: '⚠️ This is not an active ticket.', ephemeral: true });
    if (ticket.categorie !== 'purchase') return i.reply({ content: '⚠️ This command only works in purchase tickets.', ephemeral: true });

    await i.deferReply();
    try {
      const guild = await client.guilds.fetch(GUILD_ID);
      const customerId = ticket.userId;
      const member = await guild.members.fetch(customerId).catch(() => null);
      if (member && !member.roles.cache.has(CUSTOMER_ROLE_ID)) {
        await member.roles.add(CUSTOMER_ROLE_ID, 'Purchase delivered').catch(() => {});
      }

      const confirmEmbed = new EmbedBuilder()
        .setTitle('📦 Did you receive your delivery?')
        .setColor(COLOR_LIGHT_BLUE)
        .setThumbnail(LOGO)
        .setDescription(
          `<@${customerId}>, please confirm if you have successfully received your delivery.\n\n` +
          `If you click **Yes**, a review will be automatically posted in <#${REVIEW_CHANNEL_ID}>.`
        )
        .setFooter({ text: 'Zenith', iconURL: LOGO })
        .setTimestamp();

      const confirmRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`confirm_delivery_${customerId}_${ticket.productName || 'unknown'}_${ticket.plan || 'unknown'}`)
          .setLabel('Yes').setEmoji('✅').setStyle(ButtonStyle.Success)
      );

      await i.channel.send({ embeds: [confirmEmbed], components: [confirmRow] });
      await i.editReply({ content: '✅ Delivery confirmation sent to the customer.' });
    } catch (e) { await i.editReply({ content: `❌ Error: ${e.message}` }); }
    return;
  }

  // ===== /removelicense =====
  if (i.isChatInputCommand() && i.commandName === 'removelicense') {
    if (!i.member.roles.cache.has(PURCHASE_ROLE_ID)) return i.reply({ content: `You need the <@&${PURCHASE_ROLE_ID}> role.`, ephemeral: true });
    await i.deferReply();
    const targetUser = i.options.getUser('user');
    const productName = i.options.getString('product');
    try {
      const guild = await client.guilds.fetch(GUILD_ID);
      const member = await guild.members.fetch(targetUser.id);
      const existing = await removePurchase(targetUser.id, productName || null);
      if (!existing || existing.length === 0) return i.editReply({ content: `⚠️ <@${targetUser.id}> has no active license${productName ? ` for **${productName}**` : ''}.` });
      let rolesRemoved = 0;
      for (const p of existing) {
        if (p.roleId && member.roles.cache.has(p.roleId)) {
          const stillHas = (await getPurchases()).some(o => o.userId === targetUser.id && o.productName === p.productName);
          if (!stillHas) { await member.roles.remove(p.roleId, 'License removed').catch(() => {}); rolesRemoved++; }
        }
      }
      const remaining = (await getPurchases()).filter(p => p.userId === targetUser.id);
      if (remaining.length === 0 && member.roles.cache.has(CUSTOMER_ROLE_ID)) {
        await member.roles.remove(CUSTOMER_ROLE_ID, 'No active purchases').catch(() => {});
      }
      await updateOverview();
      const embed = new EmbedBuilder().setTitle('License Removed').setColor(COLOR_RED).setThumbnail(LOGO)
        .addFields(
          { name: 'Customer', value: `<@${targetUser.id}>`, inline: true },
          { name: 'Products removed', value: existing.map(e => e.productName).join(', '), inline: false },
          { name: 'Roles removed', value: `${rolesRemoved}`, inline: true }
        ).setFooter({ text: 'Zenith', iconURL: LOGO }).setTimestamp();
      await i.editReply({ embeds: [embed] });
    } catch (e) { await i.editReply({ content: `Error: ${e.message}` }); }
    return;
  }

  // ===== /suggestie =====
  if (i.isChatInputCommand() && i.commandName === 'suggestie') {
    await i.deferReply({ ephemeral: true });
    const text = i.options.getString('tekst');
    try {
      const channel = await client.channels.fetch(SUGGESTIE_CHANNEL_ID);
      const placeholder = new EmbedBuilder().setTitle('New Suggestion').setColor(COLOR_LIGHT_BLUE).setThumbnail(LOGO).setDescription('Loading...').setFooter({ text: 'Zenith', iconURL: LOGO }).setTimestamp();
      const msg = await channel.send({ embeds: [placeholder] });
      const suggestions = await getSuggestions();
      suggestions[msg.id] = { tekst: text, auteurId: i.user.id, approve: [], reject: [], gestart: Date.now() };
      await saveSuggestions(suggestions);
      const s = suggestions[msg.id];
      await msg.edit({ embeds: [buildSuggestionEmbed(s)], components: [buildSuggestionRow(msg.id, s)] });
      await i.editReply({ content: `Your suggestion has been posted in <#${SUGGESTIE_CHANNEL_ID}>.` });
    } catch (e) { await i.editReply({ content: `Error: ${e.message}` }); }
    return;
  }

  // ===== /refresh =====
  if (i.isChatInputCommand() && i.commandName === 'refresh') {
    if (!i.member.roles.cache.has(PURCHASE_ROLE_ID)) return i.reply({ content: `You need the <@&${PURCHASE_ROLE_ID}> role.`, ephemeral: true });
    await i.deferReply({ ephemeral: true });
    try {
      await restartOverview();
      await i.editReply({ content: `Overview refreshed in <#${PURCHASE_LOG_CHANNEL_ID}>.` });
    } catch (e) { await i.editReply({ content: `Error: ${e.message}` }); }
    return;
  }

  // ===== /pulleveryone =====
  // Adds everyone who authorized with the bot (guilds.join token) to this server.
  if (i.isChatInputCommand() && i.commandName === 'pulleveryone') {
    if (!KEY_ADMIN_IDS.has(i.user.id)) return i.reply({ content: 'Owners only.', ephemeral: true });
    await i.deferReply({ ephemeral: true });

    const targetGuild = i.guild;
    await targetGuild.members.fetch().catch(function () {});
    const data = await readGist().catch(function () { return null; });
    const tokens = (data && data.joinTokens) || {};
    const ids = Object.keys(tokens);
    if (!ids.length) return i.editReply({ content: '⚠️ No stored authorizations. Have people verify on the site first.' });

    let added = 0, already = 0, failed = 0;
    const failedIds = [];
    for (const uid of ids) {
      if (targetGuild.members.cache.has(uid)) { already++; continue; }
      const rec = tokens[uid] || {};
      let access = rec.access;
      if (rec.refresh) {
        try {
          const fresh = await discordFetch('/oauth2/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              client_id: CLIENT_ID,
              client_secret: CLIENT_SECRET,
              grant_type: 'refresh_token',
              refresh_token: rec.refresh,
            }).toString(),
          });
          access = fresh.access_token;
          if (fresh.refresh_token && fresh.refresh_token !== rec.refresh) {
            const d = await readGist();
            d.joinTokens[uid] = { refresh: fresh.refresh_token, access: fresh.access_token, saved: Date.now() };
            await writeGist(d);
          }
        } catch (e) { access = null; }
      }
      if (!access) { failed++; failedIds.push(uid); continue; }
      try {
        await discordFetch('/guilds/' + targetGuild.id + '/members/' + uid, {
          method: 'PUT',
          headers: { Authorization: 'Bot ' + TOKEN, 'Content-Type': 'application/json' },
          body: JSON.stringify({ access_token: access }),
        });
        added++;
      } catch (e) { failed++; failedIds.push(uid); }
      if ((added + already + failed) % 5 === 0) await new Promise(function (r) { setTimeout(r, 700); });
    }

    // People whose token expired get a nudge with an invite + re-authorize link.
    if (failedIds.length) {
      const invite = await i.channel.createInvite({ maxAge: 0, maxUses: 0, temporary: false }).catch(function () { return null; });
      const authLink = PUBLIC_URL ? PUBLIC_URL + '/oauth/start?flow=verify' : '';
      for (const uid of failedIds) {
        try {
          const user = await client.users.fetch(uid);
          const lines = ['You were invited to **' + targetGuild.name + '**.'];
          if (invite) lines.push('[Join the server](' + invite.url + ')');
          if (authLink) lines.push('[Authorize so I can add you next time](' + authLink + ')');
          await user.send({ content: lines.join('\n') });
        } catch (e) {}
      }
    }

    await i.editReply({
      content: '✅ Added **' + added + '** to **' + targetGuild.name + '**. ' +
        (already ? already + ' already there. ' : '') +
        (failed ? failed + ' failed — they got an invite/re-authorize DM.' : ''),
    });
    return;
  }

  // ===== /removekruis =====
  if (i.isChatInputCommand() && i.commandName === 'removekruis') {
    if (!i.member.roles.cache.has(PURCHASE_ROLE_ID)) return i.reply({ content: `You need the <@&${PURCHASE_ROLE_ID}> role.`, ephemeral: true });
    await i.deferReply();
    const amount = i.options.getInteger('aantal');
    try {
      const votes = await getLegitVotes();
      if (votes.reject.length === 0) return i.editReply({ content: '⚠️ No crosses to remove.' });
      const toRemove = Math.min(amount, votes.reject.length);
      votes.reject.splice(votes.reject.length - toRemove, toRemove);
      await saveLegitVotes(votes);
      await refreshLegitPoll();
      await i.editReply({ content: `✅ Removed **${toRemove}** ❌ vote(s).` });
      await logVote(i.user.id, 'reject', `removed ${toRemove} crosses`);
    } catch (e) { await i.editReply({ content: `Error: ${e.message}` }); }
    return;
  }

  // ===== /giveaway =====
  if (i.isChatInputCommand() && i.commandName === 'giveaway') {
    if (!i.member.roles.cache.has(TICKET_SUPPORT_ROLE_ID)) return i.reply({ content: `You need the <@&${TICKET_SUPPORT_ROLE_ID}> role.`, ephemeral: true });
    await i.deferReply();
    const winners = i.options.getInteger('winners');
    const item = i.options.getString('item');
    const durationMs = parseDuration(i.options.getString('time'));
    if (!durationMs || durationMs < 10000) return i.editReply({ content: '⚠️ Invalid time (min 10s).' });
    if (durationMs > 30 * 86400000) return i.editReply({ content: '⚠️ Max 30 days.' });
    try {
      const endTime = Date.now() + durationMs;
      const giveaways = await getGiveaways();
      const data = { item, winners, eindTijd: endTime, gestart: Date.now(), kanaalId: i.channelId, hostId: i.user.id, hostTag: i.user.username };
      const msg = await i.channel.send({ embeds: [buildGiveawayEmbed(data)] });
      await msg.react('🎉');
      data.messageId = msg.id;
      giveaways[msg.id] = data;
      await saveGiveaways(giveaways);
      setTimeout(() => endGiveaway(msg.id, i.channelId), durationMs);
      await i.editReply({ content: `✅ Giveaway started! Ends <t:${Math.floor(endTime/1000)}:R>.` });
    } catch (e) { await i.editReply({ content: `Error: ${e.message}` }); }
    return;
  }

  // ===== /reroll =====
  if (i.isChatInputCommand() && i.commandName === 'reroll') {
    if (!i.member.roles.cache.has(TICKET_SUPPORT_ROLE_ID)) return i.reply({ content: `You need the <@&${TICKET_SUPPORT_ROLE_ID}> role.`, ephemeral: true });
    await i.deferReply();
    const amount = i.options.getInteger('winners');
    try {
      const last = await getLastGiveaways();
      const info = last[i.channelId];
      if (!info) return i.editReply({ content: '⚠️ No ended giveaway in this channel.' });
      const channel = await client.channels.fetch(i.channelId);
      const msg = await channel.messages.fetch(info.messageId).catch(() => null);
      if (!msg) return i.editReply({ content: '⚠️ Original message not found.' });
      const { winners, totalParticipants } = await pickWinners(msg, amount);
      if (totalParticipants === 0) return i.editReply({ content: '⚠️ No participants.' });
      const g = { item: info.item, winners: amount };
      await msg.edit({ embeds: [buildGiveawayEndedEmbed(g, winners, true)] }).catch(() => {});
      if (winners.length > 0) {
        await channel.send({ content: `🎉 **Reroll!** Congratulations ${winners.map(id => `<@${id}>`).join(', ')}! You won **${info.item}**!` }).catch(() => {});
      }
      await i.editReply({ content: `✅ Rerolled (${winners.length} winners).` });
    } catch (e) { await i.editReply({ content: `Error: ${e.message}` }); }
    return;
  }

  // ===== /addeveryone =====
  if (i.isChatInputCommand() && i.commandName === 'addeveryone') {
    if (!KEY_ADMIN_IDS.has(i.user.id)) return i.reply({ content: 'Owners only.', ephemeral: true });
    await i.deferReply({ ephemeral: true });
    const targetId = String(i.options.getString('server') || i.guildId || '').trim();
    if (!/^\d{15,25}$/.test(targetId)) return i.editReply({ content: '⚠️ No target server.' });
    const targetGuild = await client.guilds.fetch(targetId).catch(() => null);
    if (!targetGuild) return i.editReply({ content: '❌ Bot is not in that server. Invite it first.' });
    await targetGuild.members.fetch().catch(() => {});

    const data = await readGist().catch(() => null);
    const tokens = (data && data.joinTokens) || {};
    const ids = Object.keys(tokens);
    if (!ids.length) return i.editReply({ content: '⚠️ No stored authorizations. Have people verify on the site first.' });

    let added = 0;
    let already = 0;
    let failed = 0;
    for (const uid of ids) {
      if (targetGuild.members.cache.has(uid)) { already++; continue; }
      const rec = tokens[uid] || {};
      let access = rec.access;
      if (rec.refresh) {
        try {
          const fresh = await discordFetch('/oauth2/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              client_id: CLIENT_ID,
              client_secret: CLIENT_SECRET,
              grant_type: 'refresh_token',
              refresh_token: rec.refresh,
            }).toString(),
          });
          access = fresh.access_token;
          if (fresh.refresh_token && fresh.refresh_token !== rec.refresh) {
            const d = await readGist();
            d.joinTokens[uid] = { refresh: fresh.refresh_token, access: fresh.access_token, saved: Date.now() };
            await writeGist(d);
          }
        } catch (e) { access = null; }
      }
      if (!access) { failed++; continue; }
      try {
        await discordFetch('/guilds/' + targetId + '/members/' + uid, {
          method: 'PUT',
          headers: { Authorization: 'Bot ' + TOKEN, 'Content-Type': 'application/json' },
          body: JSON.stringify({ access_token: access }),
        });
        added++;
      } catch (e) { failed++; }
      if ((added + already + failed) % 5 === 0) await new Promise(function (r) { setTimeout(r, 700); });
    }
    await i.editReply({
      content: '✅ Added **' + added + '** to **' + targetGuild.name + '**. ' +
        (already ? already + ' already there. ' : '') +
        (failed ? failed + ' failed — they need to authorize again.' : ''),
    });
    return;
  }

  // ===== /clear =====
  if (i.isChatInputCommand() && i.commandName === 'clear') {
    if (!i.member.roles.cache.has(TICKET_SUPPORT_ROLE_ID)) return i.reply({ content: `You need the <@&${TICKET_SUPPORT_ROLE_ID}> role.`, ephemeral: true });
    await i.deferReply({ ephemeral: true });
    const amount = i.options.getInteger('amount');
    try {
      const deleted = await i.channel.bulkDelete(amount, true);
      await i.editReply({ content: `✅ Deleted **${deleted.size}** messages.` });
    } catch (e) { await i.editReply({ content: `Error: ${e.message}` }); }
    return;
  }

  // ===== /ban =====
  if (i.isChatInputCommand() && i.commandName === 'ban') {
    if (!i.member.roles.cache.has(TICKET_SUPPORT_ROLE_ID)) return i.reply({ content: `You need the <@&${TICKET_SUPPORT_ROLE_ID}> role.`, ephemeral: true });
    await i.deferReply();
    const targetUser = i.options.getUser('user');
    const durationStr = i.options.getString('duration');
    const reason = i.options.getString('reason') || 'No reason provided';
    let durationMs = null;
    if (durationStr) {
      durationMs = parseDuration(durationStr);
      if (!durationMs) return i.editReply({ content: '⚠️ Invalid duration.' });
      if (durationMs < 60000) return i.editReply({ content: '⚠️ Min 1 minute.' });
      if (durationMs > 365 * 86400000) return i.editReply({ content: '⚠️ Max 1 year.' });
    }
    try {
      const guild = await client.guilds.fetch(GUILD_ID);
      const existingBan = await guild.bans.fetch(targetUser.id).catch(() => null);
      if (existingBan) return i.editReply({ content: `⚠️ <@${targetUser.id}> is already banned.` });
      try {
        await targetUser.send({ embeds: [new EmbedBuilder().setTitle('You have been banned').setColor(COLOR_RED).setThumbnail(LOGO)
          .addFields(
            { name: 'Server', value: 'Zenith', inline: true },
            { name: 'Duration', value: durationMs ? formatShortDuration(durationMs) : 'Permanent', inline: true },
            { name: 'Reason', value: reason, inline: false }
          ).setFooter({ text: 'Zenith', iconURL: LOGO }).setTimestamp()] });
      } catch (e) {}
      await guild.bans.create(targetUser.id, { reason: `${reason} | by ${i.user.tag}` });
      if (durationMs) await addTemporaryBan(targetUser.id, GUILD_ID, Date.now() + durationMs);
      try {
        const log = await client.channels.fetch(BAN_LOG_CHANNEL_ID);
        if (log) await log.send({ embeds: [new EmbedBuilder().setColor(COLOR_RED).setTitle('🔨 Ban')
          .setThumbnail(targetUser.displayAvatarURL())
          .addFields(
            { name: 'User', value: `${targetUser.tag} (<@${targetUser.id}>)`, inline: false },
            { name: 'Moderator', value: `<@${i.user.id}>`, inline: true },
            { name: 'Duration', value: durationMs ? formatShortDuration(durationMs) : 'Permanent', inline: true },
            { name: 'Reason', value: reason, inline: false }
          ).setFooter({ text: 'Zenith', iconURL: LOGO }).setTimestamp()] });
      } catch (e) {}
      await i.editReply({ content: `✅ Banned <@${targetUser.id}>${durationMs ? ` for ${formatShortDuration(durationMs)}` : ' permanently'}.` });
    } catch (e) { await i.editReply({ content: `Error: ${e.message}` }); }
    return;
  }

  // ===== /unban =====
  if (i.isChatInputCommand() && i.commandName === 'unban') {
    if (!i.member.roles.cache.has(TICKET_SUPPORT_ROLE_ID)) return i.reply({ content: `You need the <@&${TICKET_SUPPORT_ROLE_ID}> role.`, ephemeral: true });
    await i.deferReply();
    const userId = i.options.getString('user_id').trim();
    const reason = i.options.getString('reason') || 'No reason provided';
    if (!/^\d{17,20}$/.test(userId)) return i.editReply({ content: '⚠️ Invalid Discord ID.' });
    try {
      const guild = await client.guilds.fetch(GUILD_ID);
      const existingBan = await guild.bans.fetch(userId).catch(() => null);
      if (!existingBan) return i.editReply({ content: `⚠️ User \`${userId}\` is not banned.` });
      await guild.bans.remove(userId, `${reason} | by ${i.user.tag}`);
      await removeBanRecord(userId, GUILD_ID);
      try {
        const log = await client.channels.fetch(BAN_LOG_CHANNEL_ID);
        if (log) await log.send({ embeds: [new EmbedBuilder().setColor(COLOR_LIGHT_BLUE).setTitle('🔓 Unban')
          .addFields(
            { name: 'User', value: `${existingBan.user.tag} (<@${userId}>)`, inline: false },
            { name: 'Moderator', value: `<@${i.user.id}>`, inline: true },
            { name: 'Reason', value: reason, inline: false }
          ).setFooter({ text: 'Zenith', iconURL: LOGO }).setTimestamp()] });
      } catch (e) {}
      await i.editReply({ content: `✅ Unbanned ${existingBan.user.tag}.` });
    } catch (e) { await i.editReply({ content: `Error: ${e.message}` }); }
    return;
  }

  // ===== /add =====
  if (i.isChatInputCommand() && i.commandName === 'add') {
    if (!i.member.roles.cache.has(TICKET_SUPPORT_ROLE_ID)) return i.reply({ content: `You need the <@&${TICKET_SUPPORT_ROLE_ID}> role.`, ephemeral: true });
    await i.deferReply({ ephemeral: true });
    const tickets = await getTickets();
    const ticket = tickets[i.channelId];
    if (!ticket) return i.editReply({ content: 'Not an active ticket.' });
    const targetUser = i.options.getUser('user');
    try {
      await i.channel.permissionOverwrites.edit(targetUser.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true });
      if (!ticket.extraUsers) ticket.extraUsers = [];
      if (!ticket.extraUsers.includes(targetUser.id)) ticket.extraUsers.push(targetUser.id);
      await saveTickets(tickets);
      await i.channel.send({ content: `➕ <@${targetUser.id}> added by <@${i.user.id}>.` });
      await i.editReply({ content: `✅ Added <@${targetUser.id}>.` });
    } catch (e) { await i.editReply({ content: `Error: ${e.message}` }); }
    return;
  }

  // ===== /remove =====
  if (i.isChatInputCommand() && i.commandName === 'remove') {
    if (!i.member.roles.cache.has(TICKET_SUPPORT_ROLE_ID)) return i.reply({ content: `You need the <@&${TICKET_SUPPORT_ROLE_ID}> role.`, ephemeral: true });
    await i.deferReply({ ephemeral: true });
    const tickets = await getTickets();
    const ticket = tickets[i.channelId];
    if (!ticket) return i.editReply({ content: 'Not an active ticket.' });
    const targetUser = i.options.getUser('user');
    if (targetUser.id === ticket.userId) return i.editReply({ content: '⚠️ Cannot remove the ticket owner. Use `/close`.' });
    try {
      await i.channel.permissionOverwrites.delete(targetUser.id);
      if (ticket.extraUsers) ticket.extraUsers = ticket.extraUsers.filter(id => id !== targetUser.id);
      await saveTickets(tickets);
      await i.channel.send({ content: `➖ <@${targetUser.id}> removed by <@${i.user.id}>.` });
      await i.editReply({ content: `✅ Removed <@${targetUser.id}>.` });
    } catch (e) { await i.editReply({ content: `Error: ${e.message}` }); }
    return;
  }

  // ===== /close =====
  if (i.isChatInputCommand() && i.commandName === 'close') {
    if (!i.member.roles.cache.has(TICKET_SUPPORT_ROLE_ID)) return i.reply({ content: `You need the <@&${TICKET_SUPPORT_ROLE_ID}> role.`, ephemeral: true });
    const tickets = await getTickets();
    if (!tickets[i.channelId]) return i.reply({ content: 'Not an active ticket.', ephemeral: true });
    await i.reply({ content: '🔒 Closing ticket...' });
    await closeTicket(i.channel, i.user.id);
    return;
  }

  // ===== /rename =====
  if (i.isChatInputCommand() && i.commandName === 'rename') {
    if (!i.member.roles.cache.has(TICKET_SUPPORT_ROLE_ID)) return i.reply({ content: `You need the <@&${TICKET_SUPPORT_ROLE_ID}> role.`, ephemeral: true });
    await i.deferReply({ ephemeral: true });
    const tickets = await getTickets();
    if (!tickets[i.channelId]) return i.editReply({ content: 'Not an active ticket.' });
    const newName = i.options.getString('name').toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 100);
    if (!newName) return i.editReply({ content: '⚠️ Invalid name.' });
    try { await i.channel.setName(newName); await i.editReply({ content: `✅ Renamed to \`${newName}\`.` }); }
    catch (e) { await i.editReply({ content: `Error: ${e.message}` }); }
    return;
  }

  // ===== Select menus =====
  if (i.isStringSelectMenu()) {
    if (i.customId === 'ticket_category_select') {
      const choice = i.values[0];

      if (choice === 'purchase') {
        await i.deferReply({ ephemeral: true });
        const products = await getProducts();
        const productNames = Object.keys(products);
        if (productNames.length === 0) return i.editReply({ content: '⚠️ No products available. Please contact staff.' });
        pendingPurchases.set(i.user.id, { productName: null, plan: null, payment: null });
        const menu = new StringSelectMenuBuilder()
          .setCustomId('purchase_product_select')
          .setPlaceholder('Select a product')
          .addOptions(productNames.slice(0, 25).map(p => ({ label: p, value: p })));
        return i.editReply({
          embeds: [new EmbedBuilder().setTitle('🛒 Purchase').setDescription('Which product do you want to buy?').setColor(COLOR_LIGHT_BLUE).setThumbnail(LOGO)],
          components: [new ActionRowBuilder().addComponents(menu)]
        });
      }

      // HWID Reset — direct een modal met key + reden
      if (choice === 'hwidreset') {
        const tickets = await getTickets();
        if (Object.values(tickets).find(t => t.userId === i.user.id)) {
          return i.reply({ content: '❌ You already have an open ticket.', ephemeral: true });
        }
        const modal = new ModalBuilder().setCustomId('modal_hwid_reset').setTitle('HWID Reset');
        const input1 = new TextInputBuilder()
          .setCustomId('hwid_key')
          .setLabel('Your license key')
          .setPlaceholder('ZENITH-XXXX-XXXX-XXXX-XXXX')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMinLength(10)
          .setMaxLength(64);
        const input2 = new TextInputBuilder()
          .setCustomId('hwid_reason')
          .setLabel('Reason for HWID reset')
          .setPlaceholder('e.g. new PC, reinstalled Windows...')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(500);
        modal.addComponents(
          new ActionRowBuilder().addComponents(input1),
          new ActionRowBuilder().addComponents(input2)
        );
        return i.showModal(modal);
      }

      const cat = TICKET_CATEGORIES[choice];
      if (!cat) return i.reply({ content: 'Unknown category.', ephemeral: true });

      const tickets = await getTickets();
      if (Object.values(tickets).find(t => t.userId === i.user.id)) {
        return i.reply({ content: '❌ You already have an open ticket.', ephemeral: true });
      }

      const modal = new ModalBuilder().setCustomId(`modal_create_ticket_${choice}`).setTitle(`${cat.name} Ticket`);
      const input = new TextInputBuilder()
        .setCustomId('question_answer')
        .setLabel(choice === 'support' ? 'How can we help you?' : 'Describe the bug')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true);
      modal.addComponents(new ActionRowBuilder().addComponents(input));
      return i.showModal(modal);
    }

    if (i.customId === 'purchase_product_select') {
      const data = pendingPurchases.get(i.user.id);
      if (!data) return i.update({ content: 'Session expired. Please start over.', components: [] });
      data.productName = i.values[0];
      const planOptions = hasLimitedPlans(data.productName)
        ? [
            { label: '1 month', value: '1 month' },
            { label: 'Lifetime', value: 'lifetime' },
          ]
        : [
            { label: '1 week', value: '1 week' },
            { label: '1 month', value: '1 month' },
            { label: 'Lifetime', value: 'lifetime' },
          ];
      const planMenu = new StringSelectMenuBuilder()
        .setCustomId('purchase_plan_select').setPlaceholder('Select a plan')
        .addOptions(planOptions);
      return i.update({
        embeds: [new EmbedBuilder().setTitle('🛒 Purchase').setDescription(`**Product:** ${data.productName}\n\nWhich plan do you want?`).setColor(COLOR_LIGHT_BLUE).setThumbnail(LOGO)],
        components: [new ActionRowBuilder().addComponents(planMenu)]
      });
    }

    if (i.customId === 'purchase_plan_select') {
      const data = pendingPurchases.get(i.user.id);
      if (!data) return i.update({ content: 'Session expired. Please start over.', components: [] });
      data.plan = i.values[0];
      const payMenu = new StringSelectMenuBuilder()
        .setCustomId('purchase_payment_select').setPlaceholder('Select a payment method')
        .addOptions(
          Object.entries(PAYMENT_METHODS).map(([key, m]) => {
            const id = emojiToId(m.emoji);
            return { label: m.name, value: key, emoji: id ? { id } : undefined };
          })
        );
      return i.update({
        embeds: [new EmbedBuilder().setTitle('🛒 Purchase')
          .setDescription(`**Product:** ${data.productName}\n**Plan:** ${data.plan}\n\nWhich payment method do you want to use?`)
          .setColor(COLOR_LIGHT_BLUE).setThumbnail(LOGO)],
        components: [new ActionRowBuilder().addComponents(payMenu)]
      });
    }

    if (i.customId === 'purchase_payment_select') {
      const data = pendingPurchases.get(i.user.id);
      if (!data) return i.update({ content: 'Session expired. Please start over.', components: [] });
      data.payment = i.values[0];
      const paymentName = PAYMENT_METHODS[data.payment]?.name || data.payment;
      await i.deferUpdate();
      try {
        const guild = await client.guilds.fetch(GUILD_ID);
        const ticketChannel = await createTicket(guild, i.user, 'purchase', {
          productName: data.productName,
          plan: data.plan,
          paymentName,
        });
        pendingPurchases.delete(i.user.id);
        await i.editReply({ content: `✅ Ticket created: <#${ticketChannel.id}>`, embeds: [], components: [] });
      } catch (e) {
        pendingPurchases.delete(i.user.id);
        await i.editReply({ content: `❌ Error: ${e.message}`, embeds: [], components: [] });
      }
      return;
    }

    if (i.customId === 'product_remove_select') {
      if (!i.member.roles.cache.has(PURCHASE_ROLE_ID)) return i.reply({ content: 'No permission.', ephemeral: true });
      const productName = i.values[0];
      const products = await getProducts();
      if (!products[productName]) return i.update({ content: 'Product not found.', components: [] });
      delete products[productName];
      await saveProducts(products);
      await updateProductPanel();
      return i.update({ content: `✅ Product **${productName}** removed.`, components: [] });
    }

    // Rename product — select -> modal
    if (i.customId === 'product_rename_select') {
      if (!i.member.roles.cache.has(PURCHASE_ROLE_ID)) return i.reply({ content: 'No permission.', ephemeral: true });
      const productName = i.values[0];
      const products = await getProducts();
      if (!products[productName]) return i.update({ content: 'Product not found.', components: [] });
      const modal = new ModalBuilder()
        .setCustomId(`product_rename_modal_${encodeURIComponent(productName)}`)
        .setTitle(`Rename: ${productName}`.slice(0, 45));
      const input1 = new TextInputBuilder()
        .setCustomId('new_name')
        .setLabel('New product name')
        .setStyle(TextInputStyle.Short)
        .setValue(productName)
        .setRequired(true);
      const input2 = new TextInputBuilder()
        .setCustomId('new_role')
        .setLabel('New role ID (leave empty to keep)')
        .setStyle(TextInputStyle.Short)
        .setValue(products[productName].roleId || '')
        .setRequired(false);
      modal.addComponents(new ActionRowBuilder().addComponents(input1), new ActionRowBuilder().addComponents(input2));
      return i.showModal(modal);
    }
  }

  // ===== Modals =====
  if (i.isModalSubmit()) {
    if (i.customId === 'product_add_modal') {
      if (!i.member.roles.cache.has(PURCHASE_ROLE_ID)) return i.reply({ content: 'No permission.', ephemeral: true });
      const name = i.fields.getTextInputValue('product_name').trim();
      const roleId = i.fields.getTextInputValue('role_id').trim().replace(/[<@&>]/g, '');
      if (!name) return i.reply({ content: '⚠️ Product name required.', ephemeral: true });
      if (!/^\d{17,20}$/.test(roleId)) return i.reply({ content: '⚠️ Invalid role ID.', ephemeral: true });
      try {
        const guild = await client.guilds.fetch(GUILD_ID);
        const role = await guild.roles.fetch(roleId).catch(() => null);
        if (!role) return i.reply({ content: '⚠️ Role not found in this server.', ephemeral: true });
        const products = await getProducts();
        if (products[name]) return i.reply({ content: `⚠️ Product **${name}** already exists.`, ephemeral: true });
        products[name] = { roleId };
        await saveProducts(products);
        await updateProductPanel();
        return i.reply({ content: `✅ Product **${name}** added with role <@&${roleId}>.`, ephemeral: true });
      } catch (e) { try { if (i.deferred || i.replied) await i.followUp({ content: `Error: ${e.message}`, ephemeral: true }); else await i.reply({ content: `Error: ${e.message}`, ephemeral: true }); } catch (_) { return null; } }
    }

    // Rename product modal
    if (i.customId.startsWith('product_rename_modal_')) {
      if (!i.member.roles.cache.has(PURCHASE_ROLE_ID)) return i.reply({ content: 'No permission.', ephemeral: true });
      const oldName = decodeURIComponent(i.customId.replace('product_rename_modal_', ''));
      const newName = i.fields.getTextInputValue('new_name').trim();
      const newRoleRaw = i.fields.getTextInputValue('new_role').trim().replace(/[<@&>]/g, '');

      if (!newName) return i.reply({ content: '⚠️ New name is required.', ephemeral: true });

      try {
        const products = await getProducts();
        if (!products[oldName]) return i.reply({ content: '⚠️ Product no longer exists.', ephemeral: true });

        let finalRole = products[oldName].roleId;
        if (newRoleRaw) {
          if (!/^\d{17,20}$/.test(newRoleRaw)) return i.reply({ content: '⚠️ Invalid role ID.', ephemeral: true });
          const guild = await client.guilds.fetch(GUILD_ID);
          const role = await guild.roles.fetch(newRoleRaw).catch(() => null);
          if (!role) return i.reply({ content: '⚠️ Role not found in this server.', ephemeral: true });
          finalRole = newRoleRaw;
        }

        if (newName !== oldName && products[newName]) {
          return i.reply({ content: `⚠️ A product named **${newName}** already exists.`, ephemeral: true });
        }

        if (newName !== oldName) {
          delete products[oldName];
        }
        products[newName] = { roleId: finalRole };
        await saveProducts(products);

        // Bestaande purchases bijwerken naar de nieuwe naam
        if (newName !== oldName) {
          const purchases = await getPurchases();
          let changed = false;
          for (const p of purchases) {
            if (p.productName === oldName) { p.productName = newName; changed = true; }
          }
          if (changed) await savePurchases(purchases);
        }

        await updateProductPanel();
        await updateOverview().catch(() => {});

        return i.reply({
          content: newName === oldName
            ? `✅ Product **${newName}** updated (role: <@&${finalRole}>).`
            : `✅ Product **${oldName}** hernoemd naar **${newName}** (role: <@&${finalRole}>). Bestaande purchases zijn bijgewerkt.`,
          ephemeral: true,
        });
      } catch (e) { try { if (i.deferred || i.replied) await i.followUp({ content: `Error: ${e.message}`, ephemeral: true }); else await i.reply({ content: `Error: ${e.message}`, ephemeral: true }); } catch (_) { return null; } }
    }

    // HWID reset modal (via dropdown)
    if (i.customId === 'modal_hwid_reset') {
      const rawKey = i.fields.getTextInputValue('hwid_key');
      const reason = i.fields.getTextInputValue('hwid_reason').trim();
      const key = keyApi.normalizeKey(rawKey);

      if (!KEY_PATTERN.test(key)) {
        return i.reply({ content: '⚠️ Invalid key format. Example: `ZENITH-XXXX-XXXX-XXXX-XXXX`.', ephemeral: true });
      }

      await i.deferReply({ ephemeral: true });

      try {
        const guild = await client.guilds.fetch(GUILD_ID);
        const ticket = await createTicket(guild, i.user, 'hwidreset', {
          question: reason || 'No reason given',
          hwidKey: key,
        });

        await addHwidResetRequest({
          userId: i.user.id,
          username: i.user.tag,
          ticketChannelId: ticket.id,
          key: key,
          reason: reason || '',
          status: 'open',
          at: Date.now(),
        }).catch(() => {});

        await i.editReply({
          content: `✅ HWID reset ticket created: <#${ticket.id}>. Staff will run \`/keyreset ${key}\` in that ticket.`,
        });
      } catch (e) {
        console.error('HWID reset ticket:', e.message);
        await i.editReply({ content: `❌ Error: ${e.message}` });
      }
      return;
    }

    if (i.customId.startsWith('modal_create_ticket_')) {
      const categoryKey = i.customId.replace('modal_create_ticket_', '');
      const question = i.fields.getTextInputValue('question_answer');
      await i.deferReply({ ephemeral: true });
      try {
        const guild = await client.guilds.fetch(GUILD_ID);
        const ticketChannel = await createTicket(guild, i.user, categoryKey, { question });
        await i.editReply({ content: `✅ Ticket created: <#${ticketChannel.id}>` });
      } catch (e) { await i.editReply({ content: `❌ Error: ${e.message}` }); }
      return;
    }
  }

  // ===== Buttons =====
  if (i.isButton()) {
    // Pagination van de Active Purchases-overzicht.
    if (i.customId.startsWith('purchasepage_')) {
      const targetPage = parseInt(i.customId.slice('purchasepage_'.length), 10);
      if (isNaN(targetPage) || targetPage < 0) {
        return i.reply({ content: 'Invalid page.', ephemeral: true });
      }
      purchaseOverviewPage.value = targetPage;
      try {
        const view = buildOverviewPage(await getPurchases());
        await i.update({ embeds: [view.embed], components: view.components });
      } catch (e) {
        try { await i.reply({ content: 'Error: ' + e.message, ephemeral: true }); } catch (_) {}
      }
      return;
    }

    // Pagination van de key-overzichten (◀ pagina ▶ onder de embed).
    if (i.customId.startsWith('keypage_')) {
      const parts = i.customId.split('_');
      const menuSlug = parts[1];
      const targetPage = parseInt(parts[2], 10);
      if (!MENUS[menuSlug] || isNaN(targetPage) || targetPage < 0) {
        return i.reply({ content: 'Invalid page.', ephemeral: true });
      }
      keyOverviewPages[menuSlug] = targetPage;
      try {
        const data = await readGist();
        const view = buildKeyOverviewPage(data.keys || {}, menuSlug);
        await i.update({ embeds: [view.embed], components: view.components });
      } catch (e) {
        try { await i.reply({ content: 'Error: ' + e.message, ephemeral: true }); } catch (_) {}
      }
      return;
    }

    if (i.customId.startsWith('confirm_delivery_')) {
      const parts = i.customId.split('_');
      const customerId = parts[2];
      const productName = parts[3] ? parts[3].replace(/_/g, ' ') : 'Unknown';
      const plan = parts[4] ? parts[4].replace(/_/g, ' ') : 'Unknown';

      if (i.user.id !== customerId) return i.reply({ content: '❌ Only the customer can confirm delivery.', ephemeral: true });
      await i.deferReply({ ephemeral: true });

      try {
        const customerUser = await client.users.fetch(customerId).catch(() => i.user);

        let reviewNum = 1;
        try {
          const reviewChannel = await client.channels.fetch(REVIEW_CHANNEL_ID).catch(() => null);
          reviewNum = await nextReviewNumber(reviewChannel);
          await writeReviewCounter(reviewNum);
          cachedReviewCounter = reviewNum;
        } catch (e) { console.error('Review counter error:', e.message); }

        const reviewEmbed = new EmbedBuilder()
          .setTitle(`Review #${reviewNum}`)
          .setColor(COLOR_GOLD)
          .setThumbnail(LOGO)
          .setAuthor({ name: customerUser.displayName || customerUser.username, iconURL: customerUser.displayAvatarURL() })
          .addFields(
            { name: 'Product', value: productName, inline: true },
            { name: 'Plan', value: plan === 'lifetime' ? 'Lifetime' : plan, inline: true },
            { name: 'Customer', value: `<@${customerId}>`, inline: true }
          )
          .setDescription('✅ Verified purchase — thank you for your review!')
          .setFooter({ text: 'Zenith', iconURL: LOGO })
          .setTimestamp();

        const reviewChannel = await client.channels.fetch(REVIEW_CHANNEL_ID).catch(() => null);
        if (reviewChannel) {
          await reviewChannel.send({ embeds: [reviewEmbed] });
        }

        const tickets = await getTickets();
        if (tickets[i.channelId]) {
          await removeTicket(i.channelId);
          setTimeout(async () => { try { await i.channel.delete('Delivery confirmed'); } catch (e) {} }, 5000);
        }

        await i.editReply({ content: `✅ Thank you! Your review has been posted in <#${REVIEW_CHANNEL_ID}>.` });
      } catch (e) {
        await i.editReply({ content: `❌ Error: ${e.message}` });
      }
      return;
    }

    if (i.customId === 'verify_accept_rules') {
      if (i.member.roles.cache.has(VERIFY_ROLE_ID)) {
        return i.reply({ content: '✅ You are already verified.', ephemeral: true });
      }
      try {
        await i.member.roles.add(VERIFY_ROLE_ID, 'Accepted rules');
        setTimeout(() => { updateRulesMessage().catch(() => {}); }, 1200);
        return i.reply({ content: '✅ You accepted the rules and are now verified!', ephemeral: true });
      } catch (e) {
        return i.reply({ content: '❌ Could not verify you: ' + e.message, ephemeral: true });
      }
    }

    if (i.customId === 'product_add') {
      if (!i.member.roles.cache.has(PURCHASE_ROLE_ID)) return i.reply({ content: 'No permission.', ephemeral: true });
      const modal = new ModalBuilder().setCustomId('product_add_modal').setTitle('Add Product');
      const input1 = new TextInputBuilder().setCustomId('product_name').setLabel('Product name').setStyle(TextInputStyle.Short).setRequired(true);
      const input2 = new TextInputBuilder().setCustomId('role_id').setLabel('Role ID (or @role)').setStyle(TextInputStyle.Short).setRequired(true);
      modal.addComponents(new ActionRowBuilder().addComponents(input1), new ActionRowBuilder().addComponents(input2));
      return i.showModal(modal);
    }

    if (i.customId === 'product_remove') {
      if (!i.member.roles.cache.has(PURCHASE_ROLE_ID)) return i.reply({ content: 'No permission.', ephemeral: true });
      const products = await getProducts();
      const list = Object.keys(products);
      if (!list.length) return i.reply({ content: '⚠️ No products to remove.', ephemeral: true });
      const menu = new StringSelectMenuBuilder().setCustomId('product_remove_select').setPlaceholder('Select product to remove')
        .addOptions(list.slice(0, 25).map(p => ({ label: p, value: p })));
      return i.reply({ content: 'Which product do you want to remove?', components: [new ActionRowBuilder().addComponents(menu)], ephemeral: true });
    }

    // Rename knop
    if (i.customId === 'product_rename') {
      if (!i.member.roles.cache.has(PURCHASE_ROLE_ID)) return i.reply({ content: 'No permission.', ephemeral: true });
      const products = await getProducts();
      const list = Object.keys(products);
      if (!list.length) return i.reply({ content: '⚠️ No products to rename.', ephemeral: true });
      const menu = new StringSelectMenuBuilder().setCustomId('product_rename_select').setPlaceholder('Select product to rename')
        .addOptions(list.slice(0, 25).map(p => ({ label: p, value: p })));
      return i.reply({ content: 'Which product do you want to rename?', components: [new ActionRowBuilder().addComponents(menu)], ephemeral: true });
    }

    if (i.customId === 'legit_approve') {
      try {
        await i.deferReply({ ephemeral: true });
        const votes = await getLegitVotes();
        votes.approve = votes.approve.filter(id => id !== i.user.id);
        votes.reject = votes.reject.filter(id => id !== i.user.id);
        votes.approve.push(i.user.id);
        const confirmed = await getConfirmedRejects();
        const newConfirmed = confirmed.filter(id => id !== i.user.id);
        if (newConfirmed.length !== confirmed.length) await saveConfirmedRejects(newConfirmed);
        await saveLegitVotes(votes);
        await i.editReply({ content: '✅ Saved as **Legit**.' });
        refreshLegitPoll().catch(function () {});
        logVote(i.user.id, 'approve', '**Are we legit?**').catch(function () {});
      } catch (e) { try { if (i.deferred || i.replied) await i.followUp({ content: `Error: ${e.message}`, ephemeral: true }); else await i.reply({ content: `Error: ${e.message}`, ephemeral: true }); } catch (_) {} }
      return;
    }

    if (i.customId === 'legit_reject') {
      try {
        await i.deferReply({ ephemeral: true });
        const tickets = await getTickets();
        const existingNotLegit = Object.entries(tickets).find(([_, t]) => t.userId === i.user.id && t.categorie === 'notlegit');
        if (existingNotLegit) return i.editReply({ content: `You already have an open proof ticket: <#${existingNotLegit[0]}>.` });
        const guild = await client.guilds.fetch(GUILD_ID);
        const cat = TICKET_CATEGORIES.notlegit;
        const channelName = `notlegit-${i.user.username}`.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 90);
        const ticketChannel = await guild.channels.create({
          name: channelName, type: ChannelType.GuildText, parent: NOT_LEGIT_TICKET_CATEGORY_ID,
          permissionOverwrites: [
            { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
            { id: i.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] },
            { id: TICKET_SUPPORT_ROLE_ID, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages] },
            { id: TICKET_TAG_ROLE_ID, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] },
            { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ReadMessageHistory] },
          ],
          topic: `Not-Legit proof from ${i.user.tag}`,
        });
        await addTicket(ticketChannel.id, i.user.id, 'notlegit');
        const nlt = await getNotLegitTickets();
        nlt[ticketChannel.id] = { userId: i.user.id, status: 'pending', createdAt: Date.now() };
        await saveNotLegitTickets(nlt);
        const promptEmbed = new EmbedBuilder()
          .setTitle('Upload proof').setColor(COLOR_RED).setThumbnail(LOGO)
          .setDescription(`Please upload your proof here (screenshots, video, files).\n\nStaff will review it and click **Positive** or **False**.`)
          .setFooter({ text: 'Zenith', iconURL: LOGO }).setTimestamp();
        const closeRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('ticket_close').setLabel('Close').setEmoji('🔒').setStyle(ButtonStyle.Danger)
        );
        await ticketChannel.send({ content: `<@${i.user.id}> <@&${TICKET_TAG_ROLE_ID}>`, embeds: [promptEmbed], components: [notLegitReviewRow(), closeRow] });
        await i.editReply({ content: `✅ Ticket created: <#${ticketChannel.id}>` });
      } catch (e) { try { await i.editReply({ content: `Error: ${e.message}` }); } catch (_) {} }
      return;
    }

    if (i.customId === 'notlegit_positive' || i.customId === 'notlegit_false') {
      if (!i.member.roles.cache.has(TICKET_SUPPORT_ROLE_ID)) return i.reply({ content: 'Only staff.', ephemeral: true });
      await i.deferReply({ ephemeral: true });
      const nlt = await getNotLegitTickets();
      const entry = nlt[i.channelId];
      const tickets = await getTickets();
      const ticket = tickets[i.channelId];
      if (!entry || !ticket || ticket.categorie !== 'notlegit') return i.editReply({ content: 'Not a Not-Legit ticket.' });
      if (entry.status !== 'pending') return i.editReply({ content: `Already reviewed as **${entry.status}**.` });
      try {
        const targetUserId = entry.userId;
        const votes = await getLegitVotes();
        const confirmed = await getConfirmedRejects();
        if (i.customId === 'notlegit_positive') {
          if (!votes.reject.includes(targetUserId)) votes.reject.push(targetUserId);
          if (!confirmed.includes(targetUserId)) confirmed.push(targetUserId);
          await saveLegitVotes(votes);
          await saveConfirmedRejects(confirmed);
          await setNotLegitStatus(i.channelId, 'positive');
          await refreshLegitPoll();
          await i.channel.send({ embeds: [new EmbedBuilder().setTitle('✅ Reviewed: Positive').setColor(COLOR_LIGHT_BLUE).setThumbnail(LOGO)
            .setDescription(`Proof from <@${targetUserId}> is **valid**. ❌ vote added.\nReviewed by: <@${i.user.id}>`)
            .setFooter({ text: 'Zenith', iconURL: LOGO }).setTimestamp()] });
          await i.editReply({ content: '✅ Positive.' });
        } else {
          await setNotLegitStatus(i.channelId, 'false');
          await i.channel.send({ embeds: [new EmbedBuilder().setTitle('❌ Reviewed: False').setColor(COLOR_RED).setThumbnail(LOGO)
            .setDescription(`Proof from <@${targetUserId}> is **not valid**. No vote added.\nReviewed by: <@${i.user.id}>`)
            .setFooter({ text: 'Zenith', iconURL: LOGO }).setTimestamp()] });
          await i.editReply({ content: '❌ False.' });
        }
      } catch (e) { try { await i.editReply({ content: `Error: ${e.message}` }); } catch (_) {} }
      return;
    }

    if (i.customId === 'ticket_close') {
      try {
        const tickets = await getTickets();
        const ticket = tickets[i.channelId];
        if (!ticket) return i.reply({ content: 'Not a ticket.', ephemeral: true });
        const isOwner = ticket.userId === i.user.id;
        const isStaff = i.member.roles.cache.has(TICKET_SUPPORT_ROLE_ID);
        if (!isOwner && !isStaff) return i.reply({ content: 'No permission.', ephemeral: true });
        await i.reply({ content: '🔒 Closing...' });
        await closeTicket(i.channel, i.user.id);
      } catch (e) { try { if (i.deferred || i.replied) await i.followUp({ content: `Error: ${e.message}`, ephemeral: true }); else await i.reply({ content: `Error: ${e.message}`, ephemeral: true }); } catch (_) {} }
      return;
    }

    if (i.customId.startsWith('suggest_approve_') || i.customId.startsWith('suggest_reject_')) {
      const messageId = i.customId.split('_').pop();
      if (!i.member.roles.cache.has(CUSTOMER_ROLE_ID)) return i.reply({ content: `You need the <@&${CUSTOMER_ROLE_ID}> role.`, ephemeral: true });
      try {
        const suggestions = await getSuggestions();
        const s = suggestions[messageId];
        if (!s) return i.reply({ content: 'Suggestion no longer exists.', ephemeral: true });
        const isApprove = i.customId.startsWith('suggest_approve_');
        s.approve = s.approve.filter(id => id !== i.user.id);
        s.reject = s.reject.filter(id => id !== i.user.id);
        if (isApprove) s.approve.push(i.user.id);
        else s.reject.push(i.user.id);
        await saveSuggestions(suggestions);
        await i.update({ embeds: [buildSuggestionEmbed(s)], components: [buildSuggestionRow(messageId, s)] });
        await logVote(i.user.id, isApprove ? 'approve' : 'reject', `suggestion: **${s.tekst.slice(0, 80)}**`);
      } catch (e) { try { if (i.deferred || i.replied) await i.followUp({ content: `Error: ${e.message}`, ephemeral: true }); else await i.reply({ content: `Error: ${e.message}`, ephemeral: true }); } catch (_) {} }
      return;
    }
  }
});

// ===== Welcome =====
client.on('guildMemberAdd', async (member) => {
  if (member.guild.id !== GUILD_ID) return;
  try {
    const channel = await client.channels.fetch(WELCOME_CHANNEL_ID).catch(() => null);
    if (!channel) return;
    const embed = new EmbedBuilder()
      .setTitle('Welcome to Zenith!')
      .setColor(COLOR_LIGHT_BLUE)
      .setThumbnail(member.user.displayAvatarURL({ dynamic: true }))
      .setDescription(
        `Welcome <@${member.id}>! 🎉\n\n` +
        `Please read the rules in <#${RULES_CHANNEL_ID}> and accept them to get access.\n\n` +
        `> 🛒 Products → <#${PRICING_CHANNEL_ID}>\n` +
        `> 🎫 Need help? Open a ticket.`
      )
      .setFooter({ text: `Member #${member.guild.memberCount}`, iconURL: LOGO })
      .setTimestamp();
    await channel.send({ embeds: [embed] });
  } catch (e) { console.error('Welcome:', e.message); }
  await updateRulesMessage();
});

// ===== Member leave =====
client.on('guildMemberRemove', async (member) => {
  if (member.guild.id !== GUILD_ID) return;
  try {
    const wasCustomer = member.roles.cache.has(CUSTOMER_ROLE_ID);
    if (wasCustomer) {
      const roles = member.roles.cache
        .filter(r => r.id !== member.guild.id)
        .map(r => r.name)
        .join(', ') || 'Geen';
      const data = await readGist();
      const keys = data.keys || {};
      const userKeys = Object.entries(keys)
        .filter(([, v]) => v.purchasedBy === member.id || v.userId === member.id)
        .map(([k, v]) => {
          const menu = MENUS[keyMenuOf(v)];
          const product = menu ? menu.name : 'FiveM';
          const status = v.banned ? 'Banned' : v.active ? 'Active' : 'Inactive';
          return '`' + k + '` — ' + product + ' (' + status + ')';
        });
      const purchases = data.purchases || [];
      const userPurchases = purchases.filter(p => p.userId === member.id);
      const purchaseLines = userPurchases.map(p => p.product + ' — ' + (p.plan || 'unknown'));
      const embed = new EmbedBuilder()
        .setTitle('🚪 Customer Left')
        .setColor(0x8B0000)
        .setThumbnail(member.displayAvatarURL({ size: 128 }))
        .addFields(
          { name: 'User', value: member.user.tag + ' (`' + member.id + '`)', inline: false },
          { name: 'Roles', value: roles, inline: false },
          { name: 'Keys (' + userKeys.length + ')', value: userKeys.length ? userKeys.join('\n') : 'Geen keys', inline: false },
          { name: 'Purchases (' + userPurchases.length + ')', value: purchaseLines.length ? purchaseLines.join('\n') : 'Geen purchases', inline: false },
        )
        .setFooter({ text: 'Zenith', iconURL: LOGO })
        .setTimestamp();
      const logCh = await client.channels.fetch(BAN_LOG_CHANNEL_ID).catch(() => null);
      if (logCh) await logCh.send({ embeds: [embed] });
    }
    const purchases = await getPurchases();
    const had = purchases.find(p => p.userId === member.id);
    if (!had) return;
    await savePurchases(purchases.filter(p => p.userId !== member.id));
    await updateOverview();
  } catch (e) {}
});

// ===== Role update (verify count) =====
client.on('guildMemberUpdate', async (oldMember, newMember) => {
  if (newMember.guild.id !== GUILD_ID) return;
  const hadRole = oldMember.roles.cache.has(VERIFY_ROLE_ID);
  const hasRole = newMember.roles.cache.has(VERIFY_ROLE_ID);
  if (hadRole !== hasRole) {
    lastVerifiedCount = Math.max(0, lastVerifiedCount + (hasRole ? 1 : -1));
    verifiedCountFetchedAt = Date.now();
    setTimeout(() => { updateRulesMessage().catch(() => {}); }, 1000);
  }
});

// ===== Channel delete =====
client.on('channelDelete', async (channel) => {
  try {
    const tickets = await getTickets();
    if (tickets[channel.id]) { delete tickets[channel.id]; await saveTickets(tickets); }
    const nlt = await getNotLegitTickets();
    if (nlt[channel.id]) { delete nlt[channel.id]; await saveNotLegitTickets(nlt); }
  } catch (e) {}
});

// ===== Ready =====
client.once('ready', async () => {
  loginState.status = 'ready';
  clearTimeout(loginWatchdog);
  clearInterval(probeInterval);
  console.log(`Online as ${client.user.tag}`);
  startStatusInterval();
  startExpiryInterval();
  startBanInterval();

  // Give the tag role access to tickets that were opened before this change.
  try {
    const openTickets = await getTickets();
    for (const channelId of Object.keys(openTickets)) {
      const ch = await client.channels.fetch(channelId).catch(function () { return null; });
      if (ch && ch.isTextBased()) {
        await ch.permissionOverwrites.edit(TICKET_TAG_ROLE_ID, {
          ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true,
        }).catch(function () {});
      }
    }
  } catch (e) { console.error('ticket tag role:', e.message); }

  await purgeLunixHx();

  await updateOverview();
  startOverviewInterval();

  await updateKeyOverview();
  startKeyOverviewInterval();

  await setupRules();
  await setupPricing();
  await setupRRPriceList();
  await setupRetracPriceList();
  await setupCS2PriceList();
  await setupSpooferPriceList();
  await setupTicketPanel();
  await setupLegitPoll();
  await setupProductPanel();
  await setupPaymentMethods();

  await restoreGiveaways();
});

// Retry login forever with backoff. A Cloudflare 429 on the Render IP can hang
// client.login() without an error, so a watchdog destroys the client and retries.
let loginAttempt = 0;
let loginWatchdog = null;
let loginRetryTimer = null;

function scheduleLoginRetry(reason) {
  if (loginRetryTimer) return;
  loginAttempt++;
  const wait = Math.min(120000, 15000 * loginAttempt);
  console.error('[login] ' + reason + '. Retry #' + loginAttempt + ' in ' + Math.round(wait / 1000) + 's');
  loginRetryTimer = setTimeout(function () {
    loginRetryTimer = null;
    startLogin();
  }, wait);
}

function startLogin() {
  loginState = { status: 'starting', error: null };
  clearTimeout(loginWatchdog);
  client.login(TOKEN).then(function () {
    loginState.status = 'token accepted, waiting for READY';
  }).catch(function (e) {
    loginState.status = 'failed';
    loginState.error = e && e.message ? e.message : String(e);
    console.error('Discord login failed:', loginState.error);
    try { client.destroy(); } catch (err) {}
    scheduleLoginRetry('login failed');
  });
  loginWatchdog = setTimeout(function () {
    if (client.readyAt) return;
    loginState.status = 'no READY after 45s';
    try { client.destroy(); } catch (err) {}
    scheduleLoginRetry('no READY after 45s');
  }, 45000);
}

startLogin();
