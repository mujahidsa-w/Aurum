// Vexo push sender: a free Cloudflare Worker.
//
// After someone sends a message, their app asks this Worker to notify the
// people it concerns (everyone else in a DM, or whoever was mentioned or
// replied to in a server). The Worker checks who is asking, reads the message
// from Firestore, and sends a push through Firebase Cloud Messaging to each of
// their phones and browsers, so notifications arrive even when Vexo is closed.
//
// One secret is needed: FIREBASE_SERVICE_ACCOUNT, the JSON key from
// Firebase Console → Project settings → Service accounts → Generate new private key.
// Optional: TURN_KEY_ID and TURN_KEY_API_TOKEN (Cloudflare Realtime → TURN) give
// calls a relay for strict mobile networks. See README.md in this folder.

const PROJECT = 'vexo-3d60f';
const ROOT = `projects/${PROJECT}/databases/(default)/documents`;
const ACCENT = '#ff8a4c';
const MAX_SENDS = 40; // Cloudflare's free plan allows 50 outgoing requests per call.
const FRESH_MS = 120000; // only messages sent in the last two minutes
const ACTIVE_MS = 4 * 60000; // a browser that is open on Vexo right now is skipped

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Range',
  'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges',
  'Access-Control-Max-Age': '86400',
};

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const { pathname } = new URL(req.url);
    if (req.method === 'GET' && pathname === '/') {
      return json({ service: 'vexo-push', ready: !!env.FIREBASE_SERVICE_ACCOUNT || env.EMULATOR === '1' });
    }
    // The YouTube player for "Watch together". YouTube refuses to play inside apps
    // (they have no https address: error 153), so the app shows this page instead.
    if (req.method === 'GET' && pathname === '/yt') return ytPage(req);
    if (req.method === 'GET' && pathname === '/preview') {
      try {
        return json(await preview(req, env));
      } catch (e) {
        return json({ error: e instanceof Error ? e.message : String(e) }, e instanceof HttpError ? e.status : 500);
      }
    }
    if (req.method === 'GET' && pathname === '/turn') {
      try {
        return json(await turn(req, env));
      } catch (e) {
        return json({ error: e instanceof Error ? e.message : String(e) }, e instanceof HttpError ? e.status : 500);
      }
    }
    if (req.method === 'POST' && pathname === '/send-due' && env.EMULATOR === '1') return json(await sendDue(env));
    // Reels: upload a video (signed in) and play it back (with ranges, for seeking).
    if (pathname.startsWith('/reels/upload') && (req.method === 'POST' || req.method === 'PUT')) {
      try {
        return json(await reelUpload(req, env, pathname));
      } catch (e) {
        return json({ error: e instanceof Error ? e.message : String(e) }, e instanceof HttpError ? e.status : 500);
      }
    }
    // Files sent in chats and spaces (300 MB, 1 GB with Premium), kept with the reels.
    if (pathname.startsWith('/files/upload') && (req.method === 'POST' || req.method === 'PUT')) {
      try {
        return json(await fileUpload(req, env, pathname));
      } catch (e) {
        return json({ error: e instanceof Error ? e.message : String(e) }, e instanceof HttpError ? e.status : 500);
      }
    }
    if (pathname.startsWith('/files/v/') && (req.method === 'GET' || req.method === 'HEAD')) return fileGet(req, env, pathname.slice('/files/v/'.length));
    if (pathname === '/reels/check' && req.method === 'GET') return json(await reelCheck(env));
    if (pathname.startsWith('/reels/v/') && (req.method === 'GET' || req.method === 'HEAD')) return reelGet(req, env, pathname.slice('/reels/v/'.length));
    // Coins for money: the packs on sale, and Lemon Squeezy telling us a payment went through.
    if (req.method === 'GET' && pathname === '/coins') return json({ packs: coinPacks(env).map(({ coins, price, url }) => ({ coins, price, url })) });
    if (req.method === 'POST' && pathname === '/gumroad') {
      try {
        return json(await gumroadPing(req, env));
      } catch (e) {
        return json({ error: e instanceof Error ? e.message : String(e) }, e instanceof HttpError ? e.status : 500);
      }
    }
    if (req.method === 'POST' && pathname === '/lemon') {
      try {
        return json(await lemonWebhook(req, env));
      } catch (e) {
        return json({ error: e instanceof Error ? e.message : String(e) }, e instanceof HttpError ? e.status : 500);
      }
    }
    if (req.method !== 'POST' || pathname !== '/notify') return json({ error: 'not-found' }, 404);
    try {
      return json(await notify(req, env));
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      return json({ error: e instanceof Error ? e.message : String(e) }, status);
    }
  },
  // Every minute (see wrangler.toml): send the "Send later" messages that are due.
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(sendDue(env).catch(() => {}));
  },
};

// ---------- base64url ----------
const enc = new TextEncoder();
function b64url(input) {
  const bytes = typeof input === 'string' ? enc.encode(input) : new Uint8Array(input);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64url(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
const unb64json = (s) => JSON.parse(new TextDecoder().decode(unb64url(s)));

// ---------- who is asking: a Firebase ID token ----------
let googleKeys = { keys: [], until: 0 };
async function signingKeys() {
  if (googleKeys.until > Date.now()) return googleKeys.keys;
  const res = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
  const body = await res.json();
  const age = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') || '')?.[1] || 3600);
  googleKeys = { keys: body.keys || [], until: Date.now() + age * 1000 };
  return googleKeys.keys;
}

export async function verifyIdToken(token, env) {
  const parts = token.split('.');
  if (parts.length !== 3) throw new HttpError(401, 'bad-token');
  let header, claims;
  try {
    header = unb64json(parts[0]);
    claims = unb64json(parts[1]);
  } catch {
    throw new HttpError(401, 'bad-token');
  }
  const now = Date.now() / 1000;
  if (claims.aud !== PROJECT || claims.iss !== `https://securetoken.google.com/${PROJECT}`) throw new HttpError(401, 'wrong-project');
  if (!claims.sub || typeof claims.sub !== 'string' || claims.exp < now || claims.iat > now + 300) throw new HttpError(401, 'expired-token');
  // The local emulator issues unsigned tokens; real ones are checked against Google's keys.
  if (env.EMULATOR !== '1') {
    if (header.alg !== 'RS256') throw new HttpError(401, 'bad-token');
    const jwk = (await signingKeys()).find((k) => k.kid === header.kid);
    if (!jwk) throw new HttpError(401, 'unknown-key');
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64url(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`));
    if (!ok) throw new HttpError(401, 'bad-signature');
  }
  return claims.sub;
}

// ---------- the Worker's own access: the service account ----------
let cached = { token: '', until: 0 };
export async function accessToken(env) {
  if (env.EMULATOR === '1') return 'owner';
  if (cached.until > Date.now() + 60000) return cached.token;
  if (!env.FIREBASE_SERVICE_ACCOUNT) throw new HttpError(503, 'not-configured: add the FIREBASE_SERVICE_ACCOUNT secret');
  let sa;
  try {
    sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
  } catch {
    throw new HttpError(503, 'FIREBASE_SERVICE_ACCOUNT is not valid JSON');
  }
  if (sa.project_id && sa.project_id !== PROJECT) throw new HttpError(503, `service account is for ${sa.project_id}, not ${PROJECT}`);
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: sa.private_key_id }))}.${b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  )}`;
  const der = Uint8Array.from(atob(String(sa.private_key).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(unsigned));
  const res = await fetch(env.OAUTH_URL || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${unsigned}.${b64url(sig)}`,
  });
  const body = await res.json().catch(() => ({}));
  if (!body.access_token) throw new HttpError(503, `service account rejected: ${body.error_description || body.error || res.status}`);
  cached = { token: body.access_token, until: Date.now() + (body.expires_in || 3600) * 1000 };
  return cached.token;
}

// ---------- Firestore over REST ----------
function value(v) {
  if (!v || typeof v !== 'object') return undefined;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('nullValue' in v) return null;
  if ('mapValue' in v) return fieldsOf(v.mapValue.fields);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(value);
  return undefined;
}
export const fieldsOf = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, value(v)]));
/** A plain value as a Firestore REST value. */
export function toValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (typeof v === 'object') return { mapValue: { fields: toFields(v) } };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  return { stringValue: String(v) };
}
const toFields = (o) => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, toValue(x)]));

function firestore(env, token) {
  const base = `${env.FIRESTORE_URL || 'https://firestore.googleapis.com'}/v1/${ROOT}`;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const check = async (res) => {
    if (res.ok) return res.json();
    throw new HttpError(502, `firestore ${res.status}: ${(await res.text()).slice(0, 200)}`);
  };
  return {
    async get(path) {
      const res = await fetch(`${base}/${path}`, { headers });
      if (res.status === 404) return null;
      return fieldsOf((await check(res)).fields);
    },
    /** Several documents in one request: path → fields, or null when missing. */
    async getAll(paths) {
      const out = {};
      if (!paths.length) return out;
      const rows = await check(await fetch(`${base}:batchGet`, { method: 'POST', headers, body: JSON.stringify({ documents: paths.map((p) => `${ROOT}/${p}`) }) }));
      for (const r of rows) {
        if (r.found) out[r.found.name.slice(ROOT.length + 1)] = fieldsOf(r.found.fields);
        else if (r.missing) out[r.missing.slice(ROOT.length + 1)] = null;
      }
      return out;
    },
    async commit(writes) {
      if (writes.length) await check(await fetch(`${base}:commit`, { method: 'POST', headers, body: JSON.stringify({ writes }) }));
    },
    /** A query over one collection: [{ id, data }]. */
    async query(structuredQuery) {
      const rows = await check(await fetch(`${base}:runQuery`, { method: 'POST', headers, body: JSON.stringify({ structuredQuery }) }));
      return rows.filter((r) => r.document).map((r) => ({ id: r.document.name.split('/').pop(), data: fieldsOf(r.document.fields) }));
    },
  };
}

// ---------- abuse limits (per Worker instance) ----------
const recent = new Map(); // message path → when it was handled
const perUser = new Map(); // uid → [window start, count]
function firstTime(path) {
  const now = Date.now();
  if (recent.size > 2000) for (const [k, t] of recent) if (now - t > FRESH_MS) recent.delete(k);
  if (recent.has(path)) return false;
  recent.set(path, now);
  return true;
}
function allowed(uid) {
  const now = Date.now();
  const w = perUser.get(uid);
  if (!w || now - w[0] > 60000) {
    perUser.set(uid, [now, 1]);
    if (perUser.size > 5000) perUser.clear();
    return true;
  }
  w[1] += 1;
  return w[1] <= 40;
}

// ---------- text ----------
const nameOf = (u) => (u && (u.displayName || u.username)) || 'VIBE';
export function plain(text) {
  return String(text || '')
    .replace(/\|\|[\s\S]+?\|\|/g, '▒▒▒')
    .replace(/<@[A-Za-z0-9]+>/g, '@…')
    .replace(/<#[A-Za-z0-9]+>/g, '#…')
    .replace(/\[([^\]\n]+)\]\(https?:\/\/[^\s)]+\)/g, '$1')
    .replace(/(\*\*|__|~~|`)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// ---------- relay servers for calls (optional) ----------
async function turn(req, env) {
  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) throw new HttpError(401, 'sign-in-required');
  await verifyIdToken(auth.slice(7), env);
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return { iceServers: [] };
  const base = `https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials`;
  const init = { method: 'POST', headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 86400 }) };
  let res = await fetch(`${base}/generate-ice-servers`, init);
  if (res.status === 404) res = await fetch(`${base}/generate`, init);
  if (!res.ok) return { iceServers: [] };
  const body = await res.json();
  const list = Array.isArray(body.iceServers) ? body.iceServers : body.iceServers ? [body.iceServers] : [];
  return { iceServers: list.filter((s) => s && s.urls) };
}

// ---------- link previews ----------
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e.toLowerCase()] ?? m,
  );
const attr = (tag, name) => {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return m ? m[2] ?? m[3] ?? m[4] ?? '' : '';
};

/** Title, description and picture of a web page, for the card under a link. */
export function parsePreview(html, pageUrl) {
  const head = html.slice(0, (html.search(/<\/head>/i) + 1 || 200000) + 7);
  const meta = {};
  for (const tag of head.match(/<meta\s[^>]*>/gi) || []) {
    const key = (attr(tag, 'property') || attr(tag, 'name')).toLowerCase();
    const content = attr(tag, 'content');
    if (key && content && !(key in meta)) meta[key] = decode(content).trim();
  }
  const titleTag = /<title[^>]*>([^<]*)<\/title>/i.exec(head)?.[1];
  const abs = (u) => {
    try {
      const x = new URL(u, pageUrl);
      return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : '';
    } catch {
      return '';
    }
  };
  const color = meta['theme-color'] || '';
  return {
    url: pageUrl,
    title: clip(meta['og:title'] || meta['twitter:title'] || decode(titleTag || '').trim(), 200),
    description: clip(meta['og:description'] || meta['twitter:description'] || meta.description || '', 300),
    image: abs(meta['og:image'] || meta['og:image:url'] || meta['twitter:image'] || ''),
    site: clip(meta['og:site_name'] || new URL(pageUrl).hostname.replace(/^www\./, ''), 80),
    color: /^#[0-9a-f]{3,8}$/i.test(color) ? color : '',
  };
}

async function preview(req, env) {
  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) throw new HttpError(401, 'sign-in-required');
  await verifyIdToken(auth.slice(7), env);
  let target;
  try {
    target = new URL(new URL(req.url).searchParams.get('url') || '');
  } catch {
    throw new HttpError(400, 'bad-url');
  }
  if (!/^https?:$/.test(target.protocol)) throw new HttpError(400, 'bad-url');
  if (env.EMULATOR !== '1' && (/^(localhost|[\d.]+|\[.*\])$/i.test(target.hostname) || target.hostname.endsWith('.local'))) throw new HttpError(400, 'bad-url');
  const res = await fetch(target.href, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; VibeBot/1.0; link previews)', Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en,ar;q=0.8' },
    redirect: 'follow',
  });
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !/html/i.test(type) || !res.body) return { url: target.href, title: '', description: '', image: '', site: '', color: '' };
  // Read at most 300 KB; the page head is near the start.
  const reader = res.body.getReader();
  const parts = [];
  let size = 0;
  while (size < 300000) {
    const { value, done } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
    if (new TextDecoder().decode(value).match(/<\/head>/i)) break;
  }
  reader.cancel().catch(() => {});
  const bytes = new Uint8Array(size);
  let off = 0;
  for (const p of parts) {
    bytes.set(p.subarray(0, Math.min(p.length, size - off)), off);
    off += p.length;
  }
  return parsePreview(new TextDecoder().decode(bytes), res.url || target.href);
}

const CALL_TEXT = {
  en: { voice: 'Incoming voice call', video: 'Incoming video call' },
  ar: { voice: 'مكالمة صوتية واردة', video: 'مكالمة فيديو واردة' },
};

// ---------- the request ----------
const PATH = /^(?:dms\/([A-Za-z0-9_-]{1,128})|servers\/([A-Za-z0-9_-]{1,128})\/(channels|threads)\/([A-Za-z0-9_-]{1,128}))\/messages\/([A-Za-z0-9_-]{1,128})$/;

async function notify(req, env) {
  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) throw new HttpError(401, 'sign-in-required');
  const uid = await verifyIdToken(auth.slice(7), env);
  if (!allowed(uid)) throw new HttpError(429, 'slow-down');
  const body = await req.json().catch(() => ({}));
  const path = String(body.path || '');
  const call = /^dms\/([A-Za-z0-9_-]{1,128})\/call$/.exec(path);
  if (call) return notifyCall(env, uid, call[1]);
  const m = PATH.exec(path);
  if (!m) throw new HttpError(400, 'bad-path');
  if (!firstTime(path)) return { sent: 0, reason: 'already-sent' };
  const [, dmId, sid, kind, cid, mid] = m;
  const isThread = kind === 'threads';

  const fs = firestore(env, await accessToken(env));
  const msg = await fs.get(path);
  if (!msg) throw new HttpError(404, 'no-message');
  if (msg.authorId !== uid) throw new HttpError(403, 'not-your-message');
  if ((msg.kind || 'default') !== 'default') return { sent: 0, reason: 'system-message' };
  if (!msg.createdAt || Date.now() - msg.createdAt > FRESH_MS) return { sent: 0, reason: 'too-old' };
  const fallback = plain(msg.content) || (msg.attachments?.length ? '📎' : '…');

  let recipients = [];
  let title = '';
  let text = '';
  let url = '';
  if (dmId) {
    const docs = await fs.getAll([`dms/${dmId}`, `users/${uid}`]);
    const dm = docs[`dms/${dmId}`];
    if (!dm || !Array.isArray(dm.members) || !dm.members.includes(uid)) throw new HttpError(403, 'not-in-dm');
    recipients = dm.members.filter((x) => typeof x === 'string' && x !== uid).slice(0, 10);
    const who = nameOf(docs[`users/${uid}`]);
    const snippet = (dm.lastMessageBy === uid && dm.lastSnippet) || fallback;
    title = dm.type === 'group' ? dm.name || who : who;
    text = dm.type === 'group' ? `${who}: ${snippet}` : snippet;
    url = `/channels/@me/${dmId}`;
  } else {
    const candidates = [...new Set([...(Array.isArray(msg.mentions) ? msg.mentions : []), msg.replyTo?.authorId])]
      .filter((x) => typeof x === 'string' && x && x !== uid)
      .slice(0, 20);
    if (!candidates.length) return { sent: 0, reason: 'nobody-to-notify' };
    const docs = await fs.getAll([`servers/${sid}`, `servers/${sid}/${kind}/${cid}`, `users/${uid}`, ...candidates.map((r) => `users/${r}/inbox/${mid}`)]);
    // Only people the sender's app actually notified (an inbox entry, checked by the rules).
    recipients = candidates.filter((r) => docs[`users/${r}/inbox/${mid}`]?.authorId === uid);
    const snippet = docs[`users/${recipients[0]}/inbox/${mid}`]?.snippet || fallback;
    const place = docs[`servers/${sid}/${kind}/${cid}`];
    const where = isThread ? place?.name || '' : `#${place?.name || ''}`;
    const server = docs[`servers/${sid}`]?.name || '';
    title = `${nameOf(docs[`users/${uid}`])} (${where}${server ? `, ${server}` : ''})`;
    text = plain(snippet) || fallback;
    url = isThread ? `/channels/${sid}/${place?.parentId || ''}/t/${cid}` : `/channels/${sid}/${cid}`;
  }
  if (!recipients.length) return { sent: 0, reason: 'nobody-to-notify' };

  return deliver(env, fs, recipients, () => ({ title, body: text }), url, dmId ? { dm: true } : { sid });
}

// ---------- focus modes and muted spaces (the same rules as src/lib/focus.ts) ----------
function localClock(tz, at) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz || 'UTC', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(at));
    const get = (type) => parts.find((p) => p.type === type)?.value ?? '';
    const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
    return { day: day < 0 ? new Date(at).getUTCDay() : day, minute: (Number(get('hour')) % 24) * 60 + Number(get('minute')) };
  } catch {
    const d = new Date(at);
    return { day: d.getUTCDay(), minute: d.getUTCHours() * 60 + d.getUTCMinutes() };
  }
}
/** The focus mode that is on for this person right now, if any. */
export function activeFocus(user, at = Date.now()) {
  const modes = Array.isArray(user?.focus) ? user.focus.slice(0, 4) : [];
  if (!modes.length) return null;
  const { day, minute } = localClock(user.tz, at);
  const yesterday = (day + 6) % 7;
  for (const f of modes) {
    if (!f || f.on === false || typeof f.from !== 'number' || typeof f.to !== 'number' || f.from === f.to) continue;
    const days = Array.isArray(f.days) ? f.days : [0, 1, 2, 3, 4, 5, 6];
    if (f.from < f.to ? days.includes(day) && minute >= f.from && minute < f.to : (days.includes(day) && minute >= f.from) || (days.includes(yesterday) && minute < f.to)) return f;
  }
  return null;
}
/** Whether this person wants a push for this: Do Not Disturb, muted spaces and focus modes say no. */
export function wants(user, settings, where, at = Date.now()) {
  if (!user || user.status === 'dnd') return false;
  if (where.sid && Array.isArray(settings?.muted) && settings.muted.includes(where.sid)) return false;
  const f = activeFocus(user, at);
  if (f && (where.sid || f.dms === false)) return false;
  return true;
}

/** Send one notification to every phone and browser of these people. text(lang) gives the words. */
async function deliver(env, fs, recipients, text, url, where = {}, maxSends = MAX_SENDS) {
  const docs = await fs.getAll(recipients.flatMap((r) => [`users/${r}`, `pushTokens/${r}`, `userSettings/${r}`]));
  const sends = [];
  for (const r of recipients) {
    if (!wants(docs[`users/${r}`], docs[`userSettings/${r}`], where)) continue;
    for (const [deviceId, d] of Object.entries(docs[`pushTokens/${r}`]?.d || {})) {
      if (!d || typeof d.token !== 'string' || !d.token) continue;
      // A browser tab that is open on Vexo shows the message itself.
      if (d.platform === 'web' && d.active && Date.now() - (d.at || 0) < ACTIVE_MS) continue;
      sends.push({ uid: r, deviceId, token: d.token, platform: d.platform, lang: d.lang === 'ar' ? 'ar' : 'en' });
    }
  }

  const fcm = `${env.FCM_URL || 'https://fcm.googleapis.com'}/v1/projects/${PROJECT}/messages:send`;
  const token = await accessToken(env);
  const results = await Promise.all(
    sends.slice(0, maxSends).map(async (s) => {
      const t = text(s.lang);
      const payload = { title: clip(t.title, 120), body: clip(t.body, 240), url, tag: t.tag || url };
      const message =
        s.platform === 'android'
          ? {
              token: s.token,
              notification: { title: payload.title, body: payload.body },
              data: { url, tag: payload.tag },
              android: {
                priority: 'high',
                ttl: '86400s',
                notification: { channel_id: 'messages', icon: 'ic_stat_vexo', color: ACCENT, sound: 'default', default_vibrate_timings: true, notification_priority: 'PRIORITY_HIGH' },
              },
            }
          : // Browsers and home-screen apps: Vexo's service worker shows it (public/sw.js).
            { token: s.token, data: payload, webpush: { headers: { Urgency: 'high', TTL: '86400' } } };
      const res = await fetch(fcm, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ message }) });
      if (res.ok) return { ok: true };
      const err = await res.json().catch(() => ({}));
      const code = (err.error?.details || []).find((d) => d.errorCode)?.errorCode || err.error?.status || '';
      const gone = res.status === 404 || code === 'UNREGISTERED' || (code === 'INVALID_ARGUMENT' && /registration token/i.test(err.error?.message || ''));
      return { ok: false, gone, s, code };
    }),
  );

  // Forget phones and browsers that no longer accept pushes.
  const dead = new Map();
  for (const r of results) if (!r.ok && r.gone) dead.set(r.s.uid, [...(dead.get(r.s.uid) || []), r.s.deviceId]);
  await fs
    .commit(
      [...dead].map(([r, ids]) => ({
        update: { name: `${ROOT}/pushTokens/${r}`, fields: {} },
        updateMask: { fieldPaths: ids.map((id) => `d.\`${id.replace(/[`\\]/g, '')}\``) },
        currentDocument: { exists: true },
      })),
    )
    .catch(() => {});

  return {
    sent: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).map((r) => r.code || 'error'),
    removed: [...dead.values()].flat().length,
  };
}

/** Someone started a call in a DM: ring the others' phones. */
async function notifyCall(env, uid, dmId) {
  const fs = firestore(env, await accessToken(env));
  const docs = await fs.getAll([`dms/${dmId}`, `users/${uid}`]);
  const dm = docs[`dms/${dmId}`];
  if (!dm || !Array.isArray(dm.members) || !dm.members.includes(uid)) throw new HttpError(403, 'not-in-dm');
  if (!dm.call || dm.call.by !== uid || !dm.call.at || Date.now() - dm.call.at > 60000) return { sent: 0, reason: 'no-call' };
  if (!firstTime(`call:${dmId}:${dm.call.at}`)) return { sent: 0, reason: 'already-sent' };
  const who = nameOf(docs[`users/${uid}`]);
  const kind = dm.call.video ? 'video' : 'voice';
  const recipients = dm.members.filter((x) => typeof x === 'string' && x !== uid).slice(0, 10);
  const title = dm.type === 'group' ? dm.name || who : who;
  return deliver(env, fs, recipients, (lang) => ({ title, body: (dm.type === 'group' ? `${who}: ` : '') + CALL_TEXT[lang][kind], tag: `call:${dmId}` }), `/channels/@me/${dmId}`, { dm: true });
}

// ---------- send later ----------
const PER_RUN = 4; // messages per minute: stays inside the free plan's 50 requests per run
const PUSH_PER_MESSAGE = 8;

/** Send every "Send later" message whose time has come (a few per run, oldest first). */
export async function sendDue(env, now = Date.now()) {
  const fs = firestore(env, await accessToken(env));
  const due = await fs.query({
    from: [{ collectionId: 'scheduled' }],
    where: { fieldFilter: { field: { fieldPath: 'sendAt' }, op: 'LESS_THAN_OR_EQUAL', value: { timestampValue: new Date(now).toISOString() } } },
    orderBy: [{ field: { fieldPath: 'sendAt' }, direction: 'ASCENDING' }],
    limit: PER_RUN,
  });
  const out = { sent: 0, dropped: 0, skipped: 0 };
  for (const { id, data } of due) {
    try {
      out[await sendOne(env, fs, id, data)] += 1;
    } catch {
      out.skipped += 1; // someone else sent it first, or Firestore said no: try again next minute
    }
  }
  return out;
}

const can = (server, member, uid, perm) => {
  if (!server || !member) return false;
  if (server.ownerId === uid) return true;
  const roles = Array.isArray(member.roles) ? member.roles : [];
  const pr = server.permRoles || {};
  return [...(pr.admin || []), ...(pr[perm] || [])].some((r) => roles.includes(r));
};

/** The same room checks as firestore.rules: who can see and write, locks and timeouts. */
const accessOk = (server, member, uid, mode, roles) =>
  !mode || mode === 'all' || can(server, member, uid, 'admin') || (mode === 'roles' && (member?.roles || []).some((r) => (roles || []).includes(r)));
export function mayWrite(server, member, uid, room, now = Date.now()) {
  if (!room || !member) return false;
  if (!accessOk(server, member, uid, room.view, room.viewRoles) || !accessOk(server, member, uid, room.send, room.sendRoles)) return false;
  if (room.locked === true && !can(server, member, uid, 'manageMessages')) return false;
  if (room.type === 'announcement' && !can(server, member, uid, 'manageMessages')) return false;
  if (typeof member.timeoutUntil === 'number' && member.timeoutUntil > now) return false;
  return true;
}

/** One scheduled message: check the author may still post there, then send it as them. */
async function sendOne(env, fs, id, s) {
  const claim = { delete: `${ROOT}/scheduled/${id}`, currentDocument: { exists: true } };
  const drop = async () => {
    await fs.commit([claim]).catch(() => {});
    return 'dropped';
  };
  const author = s.authorId;
  const content = typeof s.content === 'string' ? s.content.slice(0, 4000) : '';
  if (typeof author !== 'string' || !author || !content.trim()) return drop();
  const p = String(s.basePath || '').split('/');
  const mid = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  const snippet = clip(plain(typeof s.snippet === 'string' && s.snippet ? s.snippet : content), 200);
  const message = { authorId: author, content, editedAt: 0, replyTo: null, attachments: [], reactions: {}, mentions: [], mentionsEveryone: false, pinned: false, kind: 'default', scheduled: true };
  const writes = [claim];
  let recipients = [];
  let title = '';
  let url = '';
  let where = {};
  const stamp = (path, fields, extra = []) => ({
    update: { name: `${ROOT}/${path}`, fields: toFields(fields) },
    updateMask: { fieldPaths: Object.keys(fields) },
    updateTransforms: [{ fieldPath: 'lastMessageAt', setToServerValue: 'REQUEST_TIME' }, ...extra],
    currentDocument: { exists: true },
  });

  if (p.length === 2 && p[0] === 'dms') {
    const dmId = p[1];
    const docs = await fs.getAll([`dms/${dmId}`, `users/${author}`]);
    const dm = docs[`dms/${dmId}`];
    if (!dm || !Array.isArray(dm.members) || !dm.members.includes(author)) return drop();
    const others = dm.members.filter((x) => typeof x === 'string' && x !== author);
    if (dm.type !== 'group' && others[0]) {
      const rel = await fs.get(`users/${others[0]}/relationships/${author}`);
      if (rel?.type === 'blocked') return drop();
    }
    if (typeof dm.ttl === 'number' && dm.ttl > 0) message.ttl = dm.ttl;
    writes.push(stamp(`dms/${dmId}`, { lastMessageBy: author, lastSnippet: clip(snippet, 140) }));
    recipients = others.slice(0, 10);
    const who = nameOf(docs[`users/${author}`]);
    title = dm.type === 'group' ? dm.name || who : who;
    url = `/channels/@me/${dmId}`;
    where = { dm: true };
    if (dm.type === 'group') message._push = `${who}: ${snippet}`;
  } else if (p.length === 4 && p[0] === 'servers' && (p[2] === 'channels' || p[2] === 'threads')) {
    const [, sid, kind, cid] = p;
    const docs = await fs.getAll([`servers/${sid}`, `servers/${sid}/members/${author}`, `servers/${sid}/${kind}/${cid}`, `users/${author}`]);
    const server = docs[`servers/${sid}`];
    const member = docs[`servers/${sid}/members/${author}`];
    const place = docs[`servers/${sid}/${kind}/${cid}`];
    if (!server || !member || !place) return drop();
    if (kind === 'threads' && place.archived === true) return drop();
    if (kind === 'channels' && (place.type === 'voice' || place.type === 'forum')) return drop();
    const room = kind === 'channels' ? place : await fs.get(`servers/${sid}/channels/${place.parentId}`);
    if (!mayWrite(server, member, author, room)) return drop();
    const mentions = (Array.isArray(s.mentions) ? s.mentions : []).filter((x) => typeof x === 'string' && x && x !== author).slice(0, 20);
    message.mentions = mentions;
    writes.push(
      kind === 'threads'
        ? stamp(`servers/${sid}/threads/${cid}`, { lastMessageBy: author }, [{ fieldPath: 'count', increment: { integerValue: '1' } }])
        : stamp(`servers/${sid}/channels/${cid}`, { lastMessageBy: author }),
    );
    for (const to of mentions) {
      writes.push({
        update: { name: `${ROOT}/users/${to}/inbox/${mid}`, fields: toFields({ authorId: author, serverId: sid, channelId: kind === 'threads' ? place.parentId || '' : cid, ...(kind === 'threads' ? { threadId: cid } : {}), messageId: mid, snippet, kind: 'mention' }) },
        updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }],
      });
    }
    recipients = mentions;
    title = `${nameOf(docs[`users/${author}`])} (${kind === 'threads' ? place.name || '' : `#${place.name || ''}`}, ${server.name || ''})`;
    url = kind === 'threads' ? `/channels/${sid}/${place.parentId || ''}/t/${cid}` : `/channels/${sid}/${cid}`;
    where = { sid };
  } else return drop();

  const body = message._push || snippet;
  delete message._push;
  writes.splice(1, 0, {
    update: { name: `${ROOT}/${p.join('/')}/messages/${mid}`, fields: toFields(message) },
    updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
    currentDocument: { exists: false },
  });
  // One commit: if the author's app already sent it (and removed the entry), nothing happens.
  await fs.commit(writes);
  if (recipients.length) await deliver(env, fs, recipients, () => ({ title, body }), url, where, PUSH_PER_MESSAGE).catch(() => {});
  return 'sent';
}

// ---------- the YouTube player page ----------
const YT_ID = /^[A-Za-z0-9_-]{11}$/;
export function ytPage(req) {
  const q = new URL(req.url).searchParams;
  const id = YT_ID.test(q.get('v') || '') ? q.get('v') : '';
  const start = Math.max(0, Math.floor(Number(q.get('t')) || 0));
  const tap = (q.get('tap') || 'Tap to watch').slice(0, 60).replace(/[<>&"]/g, '');
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="strict-origin-when-cross-origin"><title>Vexo player</title>
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden;font-family:system-ui,sans-serif}#p{position:absolute;inset:0;width:100%;height:100%}
#tap{position:absolute;inset:0;display:none;align-items:center;justify-content:center;gap:10px;border:0;background:rgba(0,0,0,.55);color:#fff;font-size:17px;font-weight:700;cursor:pointer}
#tap.on{display:flex}#tap svg{width:26px;height:26px}</style></head>
<body><div id="p"></div><button id="tap" type="button"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg><span>${tap}</span></button>
<script>
var player, ready = false, wantPlay = false;
var tapBtn = document.getElementById('tap');
function post(m) { m.vexoYT = 1; parent.postMessage(m, '*'); }
function tick() {
  if (!ready) return;
  var d = player.getVideoData ? player.getVideoData() : {};
  post({ type: 'tick', time: player.getCurrentTime(), duration: player.getDuration(), state: player.getPlayerState(), id: (d && d.video_id) || '' });
}
function checkBlocked() {
  setTimeout(function () { if (wantPlay && ready && player.getPlayerState() !== 1 && player.getPlayerState() !== 3) tapBtn.classList.add('on'); }, 1600);
}
tapBtn.onclick = function () { tapBtn.classList.remove('on'); if (ready) player.playVideo(); };
window.onYouTubeIframeAPIReady = function () {
  player = new YT.Player('p', {
    videoId: ${JSON.stringify(id)} || undefined,
    playerVars: { controls: 0, playsinline: 1, rel: 0, modestbranding: 1, disablekb: 1, start: ${start}, origin: location.origin },
    events: {
      onReady: function () { ready = true; post({ type: 'ready' }); tick(); },
      onStateChange: function (e) { if (e.data === 1) tapBtn.classList.remove('on'); post({ type: 'state', state: e.data }); tick(); },
      onError: function (e) { post({ type: 'error', code: e.data }); }
    }
  });
};
addEventListener('message', function (e) {
  var m = e.data;
  if (!m || !m.vexoYT || !ready) return;
  if (m.cmd === 'load') { wantPlay = true; player.loadVideoById(m.id, m.t || 0); checkBlocked(); }
  else if (m.cmd === 'cue') { wantPlay = false; player.cueVideoById(m.id, m.t || 0); }
  else if (m.cmd === 'play') { wantPlay = true; player.playVideo(); checkBlocked(); }
  else if (m.cmd === 'pause') { wantPlay = false; tapBtn.classList.remove('on'); player.pauseVideo(); }
  else if (m.cmd === 'seek') player.seekTo(m.t || 0, true);
  setTimeout(tick, 50);
});
setInterval(tick, 500);
</script>
<script src="https://www.youtube.com/iframe_api"></script>
</body></html>`;
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'autoplay=*, encrypted-media=*, fullscreen=*, picture-in-picture=*',
    },
  });
}


// ---------- coins for money (Lemon Squeezy) ----------
// COIN_PACKS (a Worker variable) lists what is on sale:
//   [{"coins":100,"price":"$0.99","url":"https://STORE.lemonsqueezy.com/buy/UUID","variant":123456}, ...]
// LEMON_SIGNING_SECRET (a Worker secret) is the webhook's signing secret.
export function coinPacks(env) {
  try {
    const list = JSON.parse(env.COIN_PACKS || '[]');
    return Array.isArray(list) ? list.filter((p) => p && Number.isInteger(p.coins) && p.coins > 0 && typeof p.url === 'string' && p.url.startsWith('https://')) : [];
  } catch {
    return [];
  }
}

export async function hmacHex(secret, body) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function sameText(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Adds the coins and records the order, once per order (purchases/{order} must not exist yet). */
async function creditOrder(env, order, uid, coins, extra) {
  const fs = firestore(env, await accessToken(env));
  try {
    await fs.commit([
      {
        update: { name: `${ROOT}/purchases/${order}`, fields: toFields({ uid, coins, ...extra, at: new Date() }) },
        currentDocument: { exists: false },
      },
      {
        transform: { document: `${ROOT}/wallets/${uid}`, fieldTransforms: [{ fieldPath: 'coins', increment: { integerValue: String(coins) } }, { fieldPath: 'bought', increment: { integerValue: String(coins) } }] },
        currentDocument: { exists: true },
      },
    ]);
  } catch (e) {
    // Shops retry until they get a 200: an order already credited is fine.
    if (/ALREADY_EXISTS|409|FAILED_PRECONDITION/.test(String(e?.message))) return { duplicate: true };
    throw e;
  }
  return { credited: coins, uid };
}

// ---------- coins for money (Gumroad) ----------
// The shop's "Ping" is set to  https://<push sender>/gumroad?key=<GUMROAD_PING_KEY>  (a Worker secret).
// Gumroad posts a form for every sale; the buyer's VIBE id comes back in url_params[uid], because
// the app opens the product page with ?uid=<id>. The coins: the pack whose "cents" is what was
// paid for one, times the quantity; for any other amount, 100 coins for each dollar.
export async function gumroadPing(req, env) {
  if (!env.GUMROAD_PING_KEY) throw new HttpError(503, 'not-configured');
  const key = new URL(req.url).searchParams.get('key') || '';
  if (!sameText(key, env.GUMROAD_PING_KEY)) throw new HttpError(401, 'bad-key');
  const f = new URLSearchParams(await req.text());
  if (f.get('refunded') === 'true' || f.get('disputed') === 'true') return { ignored: 'refunded' };
  if (f.get('test') === 'true' && env.GUMROAD_ALLOW_TEST !== '1') return { ignored: 'test' };
  const sale = String(f.get('sale_id') || '');
  const uid = String(f.get('url_params[uid]') || f.get('uid') || '');
  const quantity = Math.max(1, Math.min(100, parseInt(f.get('quantity') || '1', 10) || 1));
  const cents = parseInt(f.get('price') || '0', 10) || 0;
  const currency = String(f.get('currency') || 'usd').toLowerCase();
  if (!/^[A-Za-z0-9]{10,40}$/.test(uid) || !/^[A-Za-z0-9_=-]{4,80}$/.test(sale) || cents <= 0) throw new HttpError(400, 'unknown-order');
  if (currency !== 'usd') throw new HttpError(400, 'currency');
  const each = Math.round(cents / quantity);
  const pack = coinPacks(env).find((p) => Number(p.cents) === each);
  const coins = pack ? pack.coins * quantity : Math.floor(cents); // 1 coin per cent = 100 per dollar
  return creditOrder(env, `gumroad_${sale}`, uid, coins, { variant: String(f.get('product_permalink') || ''), total: `$${(cents / 100).toFixed(2)}` });
}

/** Credit the coins of a paid order, once per order (purchases/{order} must not exist yet). */
export async function lemonWebhook(req, env) {
  const raw = await req.text();
  if (!env.LEMON_SIGNING_SECRET) throw new HttpError(503, 'not-configured');
  const sig = (req.headers.get('X-Signature') || '').toLowerCase();
  if (!sameText(sig, await hmacHex(env.LEMON_SIGNING_SECRET, raw))) throw new HttpError(401, 'bad-signature');
  const body = JSON.parse(raw);
  if (body?.meta?.event_name !== 'order_created') return { ignored: 'event' };
  const order = body.data || {};
  const attrs = order.attributes || {};
  if (attrs.status !== 'paid') return { ignored: 'status' };
  if (attrs.test_mode && env.LEMON_ALLOW_TEST !== '1') return { ignored: 'test' };
  const uid = String(body.meta?.custom_data?.uid || '');
  const variant = String(attrs.first_order_item?.variant_id ?? '');
  const pack = coinPacks(env).find((p) => String(p.variant) === variant);
  if (!/^[A-Za-z0-9]{10,40}$/.test(uid) || !pack || !/^[A-Za-z0-9_-]{1,40}$/.test(String(order.id || ''))) throw new HttpError(400, 'unknown-order');
  const fs = firestore(env, await accessToken(env));
  try {
    await fs.commit([
      {
        update: { name: `${ROOT}/purchases/${order.id}`, fields: toFields({ uid, coins: pack.coins, variant, total: attrs.total_formatted || "", at: new Date() }) },
        currentDocument: { exists: false },
      },
      {
        transform: { document: `${ROOT}/wallets/${uid}`, fieldTransforms: [{ fieldPath: 'coins', increment: { integerValue: String(pack.coins) } }, { fieldPath: 'bought', increment: { integerValue: String(pack.coins) } }] },
        currentDocument: { exists: true },
      },
    ]);
  } catch (e) {
    // Lemon Squeezy retries a webhook until it gets a 200: an order already credited is fine.
    if (/ALREADY_EXISTS|409|FAILED_PRECONDITION/.test(String(e?.message)) ) return { duplicate: true };
    throw e;
  }
  return { credited: pack.coins, uid };
}


// ---------- reels (Cloudflare R2, binding REELS) ----------
export const REEL_MAX_BYTES = 600 * 1024 * 1024;
/** A Worker takes at most 100 MB per request, so big videos go up in parts (R2 multipart). */
export const REEL_PART_BYTES = 40 * 1024 * 1024;
const REEL_TYPES = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const KEY_RE = /^reels\/([A-Za-z0-9]{6,40})\/[a-z0-9]{10,40}\.(mp4|mov|webm|jpg|png|webp)$/;

/**
 * POST /reels/upload/start {type, size}        → {key, uploadId, partSize}
 * PUT  /reels/upload/part?key&uploadId&n (body) → {partNumber, etag}
 * POST /reels/upload/done {key, uploadId, parts} → {key}
 * The key returned goes in the reel's Firestore record.
 */
// ---------- S3-compatible storage (Backblaze B2 and the like), when R2 is not on ----------
// Worker variables: S3_ENDPOINT (e.g. s3.us-east-005.backblazeb2.com), S3_BUCKET;
// secrets: S3_KEY_ID, S3_SECRET. It offers the few R2 calls the reels code uses.
const u8 = new TextEncoder();
const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256Hex = async (data) => toHex(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? u8.encode(data) : data));
const hmacRaw = async (key, text) => crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', typeof key === 'string' ? u8.encode(key) : key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), u8.encode(text));
const s3enc = (str) => encodeURIComponent(str).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

/** AWS Signature Version 4 for one request. Returns the headers to send. */
export async function signS3({ method, host, path, query = {}, headers = {}, body = '', keyId, secret, region, date = new Date(), payloadHash }) {
  const amzDate = date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const day = amzDate.slice(0, 8);
  const hash = payloadHash || (await sha256Hex(body));
  const all = { ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).trim()])), host, 'x-amz-content-sha256': hash, 'x-amz-date': amzDate };
  const names = Object.keys(all).sort();
  const canonQuery = Object.keys(query)
    .sort()
    .map((k) => `${s3enc(k)}=${s3enc(String(query[k]))}`)
    .join('&');
  const canonPath = path.split('/').map(s3enc).join('/');
  const canon = [method, canonPath, canonQuery, names.map((n) => `${n}:${all[n]}\n`).join(''), names.join(';'), hash].join('\n');
  const scope = `${day}/${region}/s3/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, await sha256Hex(canon)].join('\n');
  let k = await hmacRaw('AWS4' + secret, day);
  k = await hmacRaw(k, region);
  k = await hmacRaw(k, 's3');
  k = await hmacRaw(k, 'aws4_request');
  const sig = toHex(await hmacRaw(k, toSign));
  const out = { ...all, authorization: `AWS4-HMAC-SHA256 Credential=${keyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${sig}` };
  delete out.host;
  return out;
}

export function s3Bucket(env) {
  // Values pasted into the dashboard often carry a space or a line break.
  env = { ...env, S3_ENDPOINT: String(env.S3_ENDPOINT).trim(), S3_BUCKET: String(env.S3_BUCKET).trim(), S3_KEY_ID: String(env.S3_KEY_ID).replace(/\s+/g, ''), S3_SECRET: String(env.S3_SECRET).replace(/\s+/g, '') };
  const host = String(env.S3_ENDPOINT).replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const region = env.S3_REGION || (/^s3\.([a-z0-9-]+)\./.exec(host)?.[1] ?? 'us-east-1');
  const base = env.S3_BASE || `https://${host}`;
  const call = async (method, key, { query = {}, headers = {}, body } = {}) => {
    const path = `/${env.S3_BUCKET}/${key}`;
    const data = body === undefined ? '' : body;
    const signed = await signS3({ method, host, path, query, headers, body: data, keyId: env.S3_KEY_ID, secret: env.S3_SECRET, region });
    const qs = Object.keys(query).length ? '?' + Object.keys(query).sort().map((k) => `${s3enc(k)}=${s3enc(String(query[k]))}`).join('&') : '';
    return fetch(`${base}${path.split('/').map(s3enc).join('/')}${qs}`, { method, headers: signed, body: method === 'GET' || method === 'HEAD' ? undefined : data });
  };
  const fail = async (r) => {
    throw new Error(`storage ${r.status}: ${(await r.text()).slice(0, 200)}`);
  };
  const tag = (xml, name) => new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1] ?? '';
  return {
    async createMultipartUpload(key, opts) {
      const r = await call('POST', key, { query: { uploads: '' }, headers: { 'content-type': opts?.httpMetadata?.contentType || 'application/octet-stream' } });
      if (!r.ok) await fail(r);
      return { uploadId: tag(await r.text(), 'UploadId') };
    },
    resumeMultipartUpload(key, uploadId) {
      return {
        async uploadPart(n, body) {
          const r = await call('PUT', key, { query: { partNumber: String(n), uploadId }, body });
          if (!r.ok) await fail(r);
          return { partNumber: n, etag: (r.headers.get('etag') || '').replace(/"/g, '') };
        },
        async complete(parts) {
          const xml = `<CompleteMultipartUpload>${parts.map((p) => `<Part><PartNumber>${p.partNumber}</PartNumber><ETag>"${p.etag}"</ETag></Part>`).join('')}</CompleteMultipartUpload>`;
          const r = await call('POST', key, { query: { uploadId }, body: xml, headers: { 'content-type': 'application/xml' } });
          const text = await r.text();
          if (!r.ok || /<Error>/.test(text)) throw new Error(`storage ${r.status}: ${text.slice(0, 200)}`);
        },
      };
    },
    async get(key, opts) {
      const headers = {};
      if (opts?.range) headers.range = `bytes=${opts.range.offset}-${opts.range.length ? opts.range.offset + opts.range.length - 1 : ''}`;
      const r = await call('GET', key, { headers });
      if (r.status === 404) return null;
      if (!r.ok) await fail(r);
      const cr = /\/(\d+)$/.exec(r.headers.get('content-range') || '');
      const len = Number(r.headers.get('content-length') || 0);
      return { body: r.body, size: cr ? Number(cr[1]) : len, range: cr ? { length: len } : undefined, httpMetadata: { contentType: r.headers.get('content-type') || 'video/mp4' } };
    },
  };
}
const s3Cache = new WeakMap();
/** Where reels are kept: the R2 binding when there is one, else an S3-compatible bucket. */
function reels(env) {
  if (env.REELS) return env.REELS;
  if (!(env.S3_ENDPOINT && env.S3_BUCKET && env.S3_KEY_ID && env.S3_SECRET)) return null;
  if (!s3Cache.has(env)) s3Cache.set(env, s3Bucket(env));
  return s3Cache.get(env);
  return null;
}

/** Open /reels/check in a browser to see whether reel storage works, step by step. */
let lastCheck = 0;
export async function reelCheck(env) {
  const out = {
    storage: env.REELS ? 'R2' : env.S3_ENDPOINT ? 'S3 (Backblaze B2)' : 'none',
    endpoint: env.S3_ENDPOINT ? String(env.S3_ENDPOINT) : undefined,
    bucket: env.S3_BUCKET ? String(env.S3_BUCKET) : undefined,
    keyId: env.S3_KEY_ID ? `set (${String(env.S3_KEY_ID).length} characters${/\s/.test(String(env.S3_KEY_ID)) ? ', with spaces — they are ignored' : ''})` : env.REELS ? undefined : 'missing',
    secret: env.S3_SECRET ? `set (${String(env.S3_SECRET).length} characters${/\s/.test(String(env.S3_SECRET)) ? ', with spaces — they are ignored' : ''})` : env.REELS ? undefined : 'missing',
    steps: [],
  };
  const b = reels(env);
  if (!b) return { ...out, ok: false };
  if (Date.now() - lastCheck < 5000) return { ...out, ok: false, error: 'wait a few seconds' };
  lastCheck = Date.now();
  const key = 'reels/healthcheck/0000000000check.mp4';
  const step = async (name, fn) => {
    try {
      const v = await fn();
      out.steps.push({ step: name, ok: true });
      return v;
    } catch (e) {
      out.steps.push({ step: name, ok: false, error: String(e?.message || e).replace(/Credential=[^,\s]+/g, 'Credential=…').slice(0, 400) });
      throw e;
    }
  };
  try {
    const { uploadId } = await step('start upload', () => b.createMultipartUpload(key, { httpMetadata: { contentType: 'video/mp4' } }));
    const up = b.resumeMultipartUpload(key, uploadId);
    const part = await step('upload a part', () => up.uploadPart(1, new TextEncoder().encode('VIBE storage check')));
    await step('finish upload', () => up.complete([part]));
    const r = await step('read it back', async () => {
      const o = await b.get(key, { range: { offset: 5, length: 7 } });
      if (!o) throw new Error('not found after upload');
      return new Response(o.body).text();
    });
    out.ok = r === 'storage';
    if (!out.ok) out.error = `read back "${r}"`;
  } catch {
    out.ok = false;
  }
  return out;
}

export async function reelUpload(req, env, pathname) {
  if (!reels(env)) throw new HttpError(503, 'reels-not-configured');
  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) throw new HttpError(401, 'sign-in-required');
  const uid = await verifyIdToken(auth.slice(7), env);
  const mine = (key) => {
    const m = KEY_RE.exec(String(key || ''));
    if (!m || m[1] !== uid) throw new HttpError(403, 'not-yours');
    return String(key);
  };
  if (pathname === '/reels/upload/start') {
    if (!allowed(uid)) throw new HttpError(429, 'slow-down');
    const { type, size } = await req.json().catch(() => ({}));
    const ext = REEL_TYPES[String(type || '').toLowerCase()];
    if (!ext) throw new HttpError(415, 'video-only');
    if (!(size > 0) || size > REEL_MAX_BYTES) throw new HttpError(413, 'too-big');
    const key = `reels/${uid}/${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}.${ext}`;
    const up = await reels(env).createMultipartUpload(key, { httpMetadata: { contentType: String(type).toLowerCase(), cacheControl: 'public, max-age=31536000, immutable' } });
    return { key, uploadId: up.uploadId, partSize: REEL_PART_BYTES };
  }
  if (pathname === '/reels/upload/part') {
    const q = new URL(req.url).searchParams;
    const key = mine(q.get('key'));
    const n = Number(q.get('n'));
    if (!Number.isInteger(n) || n < 1 || n > Math.ceil(REEL_MAX_BYTES / REEL_PART_BYTES)) throw new HttpError(400, 'bad-part');
    const body = await req.arrayBuffer();
    if (!body.byteLength || body.byteLength > REEL_PART_BYTES) throw new HttpError(413, 'too-big');
    const part = await reels(env).resumeMultipartUpload(key, String(q.get('uploadId') || '')).uploadPart(n, body);
    return { partNumber: part.partNumber, etag: part.etag };
  }
  if (pathname === '/reels/upload/done') {
    const { key, uploadId, parts } = await req.json().catch(() => ({}));
    const k = mine(key);
    if (!Array.isArray(parts) || !parts.length) throw new HttpError(400, 'no-parts');
    await reels(env).resumeMultipartUpload(k, String(uploadId || '')).complete(parts.map((p) => ({ partNumber: Number(p.partNumber), etag: String(p.etag) })));
    return { key: k };
  }
  throw new HttpError(404, 'not-found');
}

export async function reelGet(req, env, key) {
  if (!reels(env) || !KEY_RE.test(key)) return json({ error: 'not-found' }, 404);
  const range = req.headers.get('Range');
  let r;
  const m = range && /^bytes=(\d+)-(\d*)$/.exec(range);
  if (m) {
    const offset = Number(m[1]);
    r = await reels(env).get(key, { range: m[2] ? { offset, length: Number(m[2]) - offset + 1 } : { offset } });
  } else r = await reels(env).get(key);
  if (!r) return json({ error: 'not-found' }, 404);
  const headers = { ...CORS, 'Content-Type': r.httpMetadata?.contentType || 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=31536000, immutable' };
  if (m) {
    const start = Number(m[1]);
    const end = start + (r.range?.length ?? r.size - start) - 1;
    return new Response(req.method === 'HEAD' ? null : r.body, { status: 206, headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${r.size}`, 'Content-Length': String(end - start + 1) } });
  }
  return new Response(req.method === 'HEAD' ? null : r.body, { headers: { ...headers, 'Content-Length': String(r.size) } });
}


// ---------- files in chats (same bucket as reels, under files/) ----------
export const FILE_MAX_BYTES = 300 * 1024 * 1024;
export const FILE_MAX_PREMIUM = 1024 * 1024 * 1024;
const FILE_KEY_RE = /^files\/([A-Za-z0-9]{6,40})\/[a-z0-9]{10,40}\.([a-z0-9]{1,8})$/;
/** Shown in the page (pictures, video, sound); anything else downloads, so no page can run from here. */
const INLINE_RE = /^(image\/(png|jpe?g|gif|webp|avif|bmp)|video\/[a-z0-9.+-]+|audio\/[a-z0-9.+-]+)$/;

async function isPremium(env, uid) {
  try {
    const u = await firestore(env, await accessToken(env)).get(`users/${uid}`);
    return typeof u?.premiumUntil === 'number' && u.premiumUntil > Date.now();
  } catch {
    return false;
  }
}

export async function fileUpload(req, env, pathname) {
  if (!reels(env)) throw new HttpError(503, 'storage-not-configured');
  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) throw new HttpError(401, 'sign-in-required');
  const uid = await verifyIdToken(auth.slice(7), env);
  const mine = (key) => {
    const m = FILE_KEY_RE.exec(String(key || ''));
    if (!m || m[1] !== uid) throw new HttpError(403, 'not-yours');
    return String(key);
  };
  if (pathname === '/files/upload/start') {
    if (!allowed(uid)) throw new HttpError(429, 'slow-down');
    const { type, size, name } = await req.json().catch(() => ({}));
    const max = (await isPremium(env, uid)) ? FILE_MAX_PREMIUM : FILE_MAX_BYTES;
    if (!(size > 0)) throw new HttpError(400, 'empty');
    if (size > max) throw new HttpError(413, max === FILE_MAX_BYTES ? 'too-big' : 'too-big-premium');
    const mime = /^[a-z0-9.+-]{1,40}\/[a-z0-9.+-]{1,80}$/.test(String(type || '').toLowerCase()) ? String(type).toLowerCase() : 'application/octet-stream';
    const ext = (/\.([a-z0-9]{1,8})$/.exec(String(name || '').toLowerCase()) || [])[1] || 'bin';
    const key = `files/${uid}/${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}.${ext}`;
    const up = await reels(env).createMultipartUpload(key, { httpMetadata: { contentType: mime, cacheControl: 'private, max-age=31536000, immutable' } });
    return { key, uploadId: up.uploadId, partSize: REEL_PART_BYTES };
  }
  if (pathname === '/files/upload/part') {
    const q = new URL(req.url).searchParams;
    const key = mine(q.get('key'));
    const n = Number(q.get('n'));
    if (!Number.isInteger(n) || n < 1 || n > Math.ceil(FILE_MAX_PREMIUM / REEL_PART_BYTES)) throw new HttpError(400, 'bad-part');
    const body = await req.arrayBuffer();
    if (!body.byteLength || body.byteLength > REEL_PART_BYTES) throw new HttpError(413, 'too-big');
    const part = await reels(env).resumeMultipartUpload(key, String(q.get('uploadId') || '')).uploadPart(n, body);
    return { partNumber: part.partNumber, etag: part.etag };
  }
  if (pathname === '/files/upload/done') {
    const { key, uploadId, parts } = await req.json().catch(() => ({}));
    const k = mine(key);
    if (!Array.isArray(parts) || !parts.length) throw new HttpError(400, 'no-parts');
    await reels(env).resumeMultipartUpload(k, String(uploadId || '')).complete(parts.map((p) => ({ partNumber: Number(p.partNumber), etag: String(p.etag) })));
    return { key: k };
  }
  throw new HttpError(404, 'not-found');
}

export async function fileGet(req, env, key) {
  if (!reels(env) || !FILE_KEY_RE.test(key)) return json({ error: 'not-found' }, 404);
  const range = req.headers.get('Range');
  let r;
  const m = range && /^bytes=(\d+)-(\d*)$/.exec(range);
  if (m) {
    const offset = Number(m[1]);
    r = await reels(env).get(key, { range: m[2] ? { offset, length: Number(m[2]) - offset + 1 } : { offset } });
  } else r = await reels(env).get(key);
  if (!r) return json({ error: 'not-found' }, 404);
  const type = r.httpMetadata?.contentType || 'application/octet-stream';
  const inline = INLINE_RE.test(type);
  const headers = {
    ...CORS,
    'Content-Type': inline ? type : 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    ...(inline ? {} : { 'Content-Disposition': 'attachment' }),
  };
  if (m) {
    const start = Number(m[1]);
    const end = start + (r.range?.length ?? r.size - start) - 1;
    return new Response(req.method === 'HEAD' ? null : r.body, { status: 206, headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${r.size}`, 'Content-Length': String(end - start + 1) } });
  }
  return new Response(req.method === 'HEAD' ? null : r.body, { headers: { ...headers, 'Content-Length': String(r.size) } });
}
