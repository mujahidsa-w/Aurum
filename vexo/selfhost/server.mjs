// VIBE server: serves the VIBE website from this computer. Cloudflare Tunnel carries it
// to your domain, so nothing is opened on your router. The site keeps itself up to date:
// every few minutes it checks GitHub for a newer build and switches to it.
// Only Node's own modules; run with: node server.mjs
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const PORT = Number(arg('--port', process.env.VIBE_PORT || 8090));
// Only this computer (and the tunnel running on it) can reach the server directly.
const HOST = arg('--host', '127.0.0.1');
const DATA = path.resolve(arg('--data', path.join(HERE, 'data')));
const RELEASE = 'https://api.github.com/repos/mujahidsa-w/Aurum/releases/tags/vibe-site';
const ASSET = 'vibe-site.zip';
const CHECK_EVERY = 10 * 60 * 1000;
const NO_UPDATE = args.includes('--no-update');
const log = (...a) => console.log(new Date().toLocaleTimeString(), ...a);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.zip': 'application/zip',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
};

// ---------- which build is live ----------
const state = { dir: null, version: null };
async function readCurrent() {
  try {
    const cur = JSON.parse(await fsp.readFile(path.join(DATA, 'current.json'), 'utf8'));
    const dir = path.join(DATA, cur.dir);
    if (fs.existsSync(path.join(dir, 'index.html'))) Object.assign(state, { dir, version: cur.version });
  } catch {
    /* none yet */
  }
  const local = arg('--site');
  if (local) Object.assign(state, { dir: path.resolve(local), version: 'local' });
}

async function extract(zip, into) {
  await fsp.mkdir(into, { recursive: true });
  // Windows 10+ and macOS ship a tar that opens zip files; Linux usually has unzip.
  try {
    await run('tar', ['-xf', zip, '-C', into]);
  } catch {
    await run('unzip', ['-q', '-o', zip, '-d', into]);
  }
}

let checking = false;
async function update() {
  if (checking || NO_UPDATE || arg('--site')) return;
  checking = true;
  try {
    const res = await fetch(RELEASE, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'vibe-server' } });
    if (!res.ok) throw new Error(`GitHub said ${res.status}`);
    const rel = await res.json();
    const a = (rel.assets || []).find((x) => x.name === ASSET);
    if (!a) throw new Error('no site build published yet');
    const version = a.updated_at;
    if (version === state.version) return;
    log(state.version ? 'A newer VIBE is out, updating…' : 'Downloading VIBE…');
    const zipRes = await fetch(a.browser_download_url, { headers: { 'user-agent': 'vibe-server' } });
    if (!zipRes.ok) throw new Error(`download failed (${zipRes.status})`);
    await fsp.mkdir(DATA, { recursive: true });
    const zip = path.join(DATA, 'download.zip');
    await fsp.writeFile(zip, Buffer.from(await zipRes.arrayBuffer()));
    const name = 'site-' + Date.now();
    const dir = path.join(DATA, name);
    await extract(zip, dir);
    await fsp.rm(zip, { force: true });
    if (!fs.existsSync(path.join(dir, 'index.html'))) throw new Error('the download has no index.html');
    const old = state.dir;
    Object.assign(state, { dir, version });
    await fsp.writeFile(path.join(DATA, 'current.json'), JSON.stringify({ dir: name, version }));
    log('VIBE is up to date.');
    // Keep the previous build a little while for pages that are still loading its files.
    if (old && old.startsWith(DATA)) setTimeout(() => fsp.rm(old, { recursive: true, force: true }).catch(() => {}), 10 * 60 * 1000);
    for (const d of await fsp.readdir(DATA)) {
      const p = path.join(DATA, d);
      if (d.startsWith('site-') && p !== dir && p !== old) await fsp.rm(p, { recursive: true, force: true }).catch(() => {});
    }
  } catch (e) {
    log('Update check:', e.message);
  } finally {
    checking = false;
  }
}

// ---------- serving ----------
const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Frame-Options': 'SAMEORIGIN',
};
function cacheFor(rel) {
  if (rel === '/sw.js' || rel.endsWith('.html')) return 'no-cache';
  if (rel.startsWith('/assets/')) return 'public, max-age=31536000, immutable';
  return 'public, max-age=3600';
}
async function send(req, res, file, rel, status = 200) {
  const st = await fsp.stat(file);
  const headers = {
    ...SECURITY,
    'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': cacheFor(rel),
    'Last-Modified': st.mtime.toUTCString(),
    'Accept-Ranges': 'bytes',
  };
  if (req.headers['if-modified-since'] && new Date(req.headers['if-modified-since']) >= new Date(st.mtime.toUTCString()) && status === 200) {
    res.writeHead(304, headers);
    return res.end();
  }
  // Video and audio seek with byte ranges.
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && status === 200) {
    const start = range[1] ? Number(range[1]) : Math.max(0, st.size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), st.size - 1) : st.size - 1;
    if (start >= st.size || start > end) {
      res.writeHead(416, { ...headers, 'Content-Range': `bytes */${st.size}` });
      return res.end();
    }
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(status, { ...headers, 'Content-Length': st.size });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      return res.end();
    }
    if (!state.dir) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '30' });
      return res.end('VIBE is starting, try again in a minute.');
    }
    let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (rel.includes('\0')) throw new Error('bad path');
    rel = path.posix.normalize(rel);
    const file = path.join(state.dir, rel);
    // Never outside the site folder, never hidden files.
    if (!file.startsWith(state.dir) || rel.split('/').some((p) => p.startsWith('.'))) {
      res.writeHead(404);
      return res.end();
    }
    const st = await fsp.stat(file).catch(() => null);
    if (st?.isFile()) return await send(req, res, file, rel);
    if (st?.isDirectory() && fs.existsSync(path.join(file, 'index.html'))) return await send(req, res, path.join(file, 'index.html'), '/index.html');
    // A missing file with an extension is a real 404; anything else is a page of the app.
    if (path.posix.extname(rel)) {
      res.writeHead(404, { ...SECURITY, 'Content-Type': 'text/plain' });
      return res.end('Not found');
    }
    return await send(req, res, path.join(state.dir, 'index.html'), '/index.html');
  } catch {
    if (!res.headersSent) res.writeHead(400);
    res.end();
  }
});

await readCurrent();
server.listen(PORT, HOST, () => {
  log(`VIBE server is on: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  if (!state.dir) log('No site yet, downloading it now…');
});
await update();
setInterval(update, CHECK_EVERY);
