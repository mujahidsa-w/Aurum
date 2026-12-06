// Diagnose reel playback: lists the newest reels and fetches each video the way Safari does
// (a 2-byte range first, then the start and the end of the file), printing what comes back.
import { accessToken } from '../push/worker.js';

const token = await accessToken({ FIREBASE_SERVICE_ACCOUNT: process.env.FIREBASE_SERVICE_ACCOUNT });
try { console.log('service account project:', JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT).project_id); } catch { console.log('service account: unreadable'); }
const base = 'https://firestore.googleapis.com/v1/projects/vexo-3d60f/databases/(default)/documents';
for (const c of ['users', 'admins', 'lives', 'likes', 'follows']) {
  const x = await fetch(`${base}/${c}?pageSize=300&mask.fieldPaths=__name__`, { headers: { Authorization: `Bearer ${token}` } });
  console.log('count', c, x.status, ((await x.json()).documents || []).length);
}
const q = await fetch(`${base}/reels?pageSize=50`, { headers: { Authorization: `Bearer ${token}` } });
const raw = await q.json();
const rows = (raw.documents || []).map((d) => ({ document: d })).sort((a, b) => String(b.document.fields?.createdAt?.timestampValue).localeCompare(String(a.document.fields?.createdAt?.timestampValue))).slice(0, 4);
console.log('query', q.status, (raw.documents || []).length, 'reels', rows.length ? '' : JSON.stringify(raw).slice(0, 500));
const PUSH = 'https://vexo-push.vexoapp.workers.dev';
for (const r of rows) {
  const f = r.document.fields;
  const key = f.key?.stringValue;
  console.log('\n==', r.document.name.split('/').pop(), key, 'kind:', f.kind?.stringValue, 'audience:', f.audience?.stringValue);
  for (const range of ['bytes=0-1', 'bytes=0-', null]) {
    const res = await fetch(`${PUSH}/reels/v/${key}`, { headers: range ? { Range: range } : {} });
    const buf = new Uint8Array(await res.arrayBuffer());
    const head = [...buf.slice(0, 32)].map((b) => b.toString(16).padStart(2, '0')).join(' ');
    console.log(range || 'full', res.status, JSON.stringify(Object.fromEntries(res.headers)), 'got', buf.length, 'bytes; first:', head, '| ascii:', Buffer.from(buf.slice(0, 32)).toString('latin1').replace(/[^\x20-\x7e]/g, '.'));
  }
}
