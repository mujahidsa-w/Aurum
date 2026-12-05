// Make a user an admin (cash-out requests page): node scripts/make-admin.mjs <username>
// Needs FIREBASE_SERVICE_ACCOUNT (the service account key JSON) in the environment.
import { accessToken } from '../push/worker.js';

const username = String(process.argv[2] || '').trim().toLowerCase().replace(/^@/, '');
if (!/^[a-z0-9_.]{2,32}$/.test(username)) throw new Error('give a username');
const env = { FIREBASE_SERVICE_ACCOUNT: process.env.FIREBASE_SERVICE_ACCOUNT };
const token = await accessToken(env);
const base = 'https://firestore.googleapis.com/v1/projects/vexo-3d60f/databases/(default)/documents';
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
const u = await fetch(`${base}/usernames/${username}`, { headers });
if (!u.ok) throw new Error(`no user @${username} (${u.status})`);
const uid = (await u.json()).fields?.uid?.stringValue;
if (!uid) throw new Error(`@${username} has no uid`);
const w = await fetch(`${base}/admins/${uid}`, {
  method: 'PATCH',
  headers,
  body: JSON.stringify({ fields: { username: { stringValue: username }, at: { timestampValue: new Date().toISOString() } } }),
});
if (!w.ok) throw new Error(`could not write admins/${uid}: ${w.status} ${(await w.text()).slice(0, 200)}`);
console.log(`@${username} is now an admin`);
