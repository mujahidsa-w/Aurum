// Diagnose reel playback: lists the newest reels and fetches each video the way Safari does
// (a 2-byte range first, then the start and the end of the file), printing what comes back.
import { accessToken } from '../push/worker.js';

const token = await accessToken({ FIREBASE_SERVICE_ACCOUNT: process.env.FIREBASE_SERVICE_ACCOUNT });
const base = 'https://firestore.googleapis.com/v1/projects/vexo-3d60f/databases/(default)/documents';
const q = await fetch(`${base}:runQuery`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'reels' }], orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }], limit: 5 } }),
});
const raw = await q.json();
const rows = Array.isArray(raw) ? raw.filter((r) => r.document) : [];
console.log('query', q.status, rows.length, 'reels', rows.length ? '' : JSON.stringify(raw).slice(0, 500));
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
