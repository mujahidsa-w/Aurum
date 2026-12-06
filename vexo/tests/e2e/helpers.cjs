// Shared helpers for the browser tests (emulators + Vite on 5174).
const BASE = 'http://127.0.0.1:5174';
const FS = 'http://127.0.0.1:8080/v1/projects/vexo-3d60f/databases/(default)/documents';
const RUN = Date.now().toString(36).slice(-4);

let failed = 0;
const errors = [];
let shotPage = null;
let shotDir = null;
/** On a failed step, save a screenshot of this page into this folder. */
const shootOnFail = (page, dir) => {
  shotPage = page;
  shotDir = dir;
};
async function step(label, fn) {
  try {
    await fn();
    console.log('OK  ', label);
  } catch (e) {
    failed++;
    console.log('FAIL', label, '—', e.message.split('\n')[0]); if (process.env.E2E_DEBUG) console.log(e.message.split('\n').slice(0, 6).join('\n'));
    if (shotPage && shotDir) await shotPage.screenshot({ path: `${shotDir}/fail-${failed}.png` }).catch(() => {});
  }
}
const assert = (c, m) => {
  if (!c) throw new Error(m);
};
function watch(page, who) {
  page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/favicon|WebChannel|TUNNEL|net::ERR|Failed to load resource/.test(m.text()) && errors.push(`${who}: ${m.text().slice(0, 220)}`));
}
async function register(page, email, name, username) {
  await page.goto(BASE + '/register');
  await page.fill('input[type=email]', email);
  await page.getByLabel('Display name').fill(name);
  await page.waitForTimeout(300);
  await page.getByLabel('Username').fill(username);
  await page.fill('input[type=password]', 'secret123');
  await page.click('button[type=submit]');
  await page.waitForURL(/channels\/@me/, { timeout: 20000 });
}
const uidOf = (page) =>
  page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('firebaseLocalStorageDb');
        r.onsuccess = () => {
          const q = r.result.transaction('firebaseLocalStorage', 'readonly').objectStore('firebaseLocalStorage').getAll();
          q.onsuccess = () => res(q.result.find((x) => x.fbase_key.startsWith('firebase:authUser'))?.value.uid);
        };
      }),
  );
const toValue = (v) => {
  if (v === null) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (typeof v === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  return { stringValue: String(v) };
};
const fromValue = (v) => {
  if (!v) return undefined;
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromValue(x)]));
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  if ('integerValue' in v) return Number(v.integerValue);
  return Object.values(v)[0];
};
async function put(path, data) {
  const r = await fetch(`${FS}/${path}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: toValue(data).mapValue.fields }) });
  if (!r.ok) throw new Error(`seed ${path}: ${await r.text()}`);
}
async function get(path) {
  const r = await fetch(`${FS}/${path}`, { headers: { Authorization: 'Bearer owner' } });
  if (!r.ok) return null;
  return fromValue({ mapValue: (await r.json()) });
}
async function list(path) {
  const r = await fetch(`${FS}/${path}?pageSize=300`, { headers: { Authorization: 'Bearer owner' } });
  const j = await r.json();
  return (j.documents || []).map((d) => ({ id: d.name.split('/').pop(), ...fromValue({ mapValue: d }) }));
}
async function makeDm(a, b) {
  const id = [a, b].sort().join('_');
  await put(`dms/${id}`, { type: 'dm', members: [a, b].sort(), ownerId: a, name: '', lastMessageBy: '', createdAt: new Date(), lastMessageAt: new Date() });
  return id;
}
async function addMember(sid, uid) {
  await put(`servers/${sid}/members/${uid}`, { uid, roles: [], nick: '', joinedAt: new Date(), via: 'test' });
  await put(`users/${uid}/servers/${sid}`, { position: 9, joinedAt: new Date() });
}
function summary() {
  console.log(errors.length ? 'page errors:\n  ' + [...new Set(errors)].join('\n  ') : 'no page errors');
  console.log(failed ? `${failed} failed` : 'all passed');
}
module.exports = { shootOnFail, BASE, FS, RUN, step, assert, watch, register, uidOf, put, get, list, makeDm, addMember, summary, errors };
