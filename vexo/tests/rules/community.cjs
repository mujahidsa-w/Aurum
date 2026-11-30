// Rules for threads, events, polls and server emoji.
const r = require('module').createRequire(require('path').join(__dirname, '../../package.json'));
const { initializeApp } = r('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } = r('firebase/auth');
const fs = r('firebase/firestore');
const { getFirestore, connectFirestoreEmulator, doc, setDoc, updateDoc, getDocs, collection, serverTimestamp, setLogLevel, increment, arrayUnion, Timestamp, writeBatch } = fs;
setLogLevel('silent');
const tag = Date.now().toString(36).slice(-5);
async function user(name) {
  const app = initializeApp({ apiKey: 'x', projectId: 'vexo-3d60f' }, name + tag);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const { user } = await createUserWithEmailAndPassword(auth, `${name}${tag}@t.dev`, 'secret123');
  return { uid: user.uid, db };
}
let pass = 0, bad = 0;
const expect = async (label, ok, fn) => {
  let res = true, m = '';
  try { await fn(); } catch (e) { res = false; m = e.code || e.message; }
  if (res === ok) { pass++; console.log('ok  ', label); } else { bad++; console.log('BAD ', label, ok ? 'should pass' : 'should be refused', m); }
};
(async () => {
  const A = await user('a'), B = await user('b'), X = await user('x');
  const sref = doc(collection(A.db, 'servers'));
  const sid = sref.id;
  const b = writeBatch(A.db);
  b.set(sref, { name: 'S', icon: null, ownerId: A.uid, description: '', public: false, createdAt: serverTimestamp(), roles: {}, permRoles: {}, categories: [], memberCount: 1 });
  b.set(doc(A.db, 'servers', sid, 'members', A.uid), { uid: A.uid, roles: [], nick: '', joinedAt: serverTimestamp(), via: 'owner' });
  await b.commit();
  await setDoc(doc(A.db, 'servers', sid, 'channels', 'c'), { name: 'c', type: 'text', topic: '', categoryId: null, position: 0 });
  // B joins through an invite
  await setDoc(doc(A.db, 'invites', `inv${tag}`), { serverId: sid, createdBy: A.uid, createdAt: serverTimestamp() });
  await setDoc(doc(B.db, 'servers', sid, 'members', B.uid), { uid: B.uid, roles: [], nick: '', joinedAt: serverTimestamp(), via: `inv${tag}` });

  const thread = (uid, extra = {}) => ({ name: 'T', parentId: 'c', messageId: null, createdBy: uid, createdAt: serverTimestamp(), lastMessageAt: serverTimestamp(), lastMessageBy: uid, count: 0, archived: false, forum: false, snippet: '', tags: [], ...extra });
  await expect('member starts a thread', true, () => setDoc(doc(B.db, 'servers', sid, 'threads', 't1'), thread(B.uid)));
  await expect('outsider starts a thread', false, () => setDoc(doc(X.db, 'servers', sid, 'threads', 'tx'), thread(X.uid)));
  await expect('thread under a channel that does not exist', false, () => setDoc(doc(B.db, 'servers', sid, 'threads', 't2'), thread(B.uid, { parentId: 'nope' })));
  const msg = (uid) => ({ authorId: uid, content: 'hi', createdAt: serverTimestamp(), editedAt: 0, replyTo: null, attachments: [], reactions: {}, mentions: [], mentionsEveryone: false, pinned: false, kind: 'default' });
  await expect('reply in the thread, count goes up by one', true, async () => {
    const w = writeBatch(A.db);
    w.set(doc(collection(A.db, 'servers', sid, 'threads', 't1', 'messages')), msg(A.uid));
    w.update(doc(A.db, 'servers', sid, 'threads', 't1'), { lastMessageAt: serverTimestamp(), lastMessageBy: A.uid, count: increment(1) });
    await w.commit();
  });
  await expect('cheat: set the count to 99', false, () => updateDoc(doc(A.db, 'servers', sid, 'threads', 't1'), { lastMessageAt: serverTimestamp(), lastMessageBy: A.uid, count: 99 }));
  await expect("rename someone else's thread (no Manage messages)", false, () => updateDoc(doc(X.db, 'servers', sid, 'threads', 't1'), { name: 'mine', archived: false }));
  await expect('starter archives their thread', true, () => updateDoc(doc(B.db, 'servers', sid, 'threads', 't1'), { name: 'T', archived: true }));
  await expect('post in an archived thread', false, () => setDoc(doc(collection(B.db, 'servers', sid, 'threads', 't1', 'messages')), msg(B.uid)));
  await expect('forum post and first message together', true, async () => {
    const w = writeBatch(B.db);
    const t = doc(collection(B.db, 'servers', sid, 'threads'));
    w.set(t, thread(B.uid, { count: 1, forum: true, tags: ['idea'] }));
    w.set(doc(collection(B.db, 'servers', sid, 'threads', t.id, 'messages')), msg(B.uid));
    await w.commit();
  });

  const ev = (uid, extra = {}) => ({ name: 'E', description: '', startAt: Timestamp.fromMillis(Date.now() + 3600000), endAt: Timestamp.fromMillis(Date.now() + 7200000), channelId: null, place: '', createdBy: uid, createdAt: serverTimestamp(), interested: [uid], ...extra });
  await expect('owner plans an event', true, () => setDoc(doc(A.db, 'servers', sid, 'events', 'e1'), ev(A.uid)));
  await expect('member without Manage server plans one', false, () => setDoc(doc(B.db, 'servers', sid, 'events', 'e2'), ev(B.uid)));
  await expect('member says they are interested', true, () => updateDoc(doc(B.db, 'servers', sid, 'events', 'e1'), { interested: arrayUnion(B.uid) }));
  await expect('member adds someone else as interested', false, () => updateDoc(doc(B.db, 'servers', sid, 'events', 'e1'), { interested: arrayUnion('someone') }));
  await expect('member renames the event', false, () => updateDoc(doc(B.db, 'servers', sid, 'events', 'e1'), { name: 'Mine' }));
  await expect('event that ends before it starts', false, () => setDoc(doc(A.db, 'servers', sid, 'events', 'e3'), ev(A.uid, { endAt: Timestamp.fromMillis(Date.now()) })));

  await expect('owner sets a welcome screen', true, () => updateDoc(doc(A.db, 'servers', sid), { welcome: { enabled: true, description: 'hi', channels: [{ id: 'c', emoji: '👋', text: 'say hi' }] } }));
  await expect('member changes the welcome screen', false, () => updateDoc(doc(B.db, 'servers', sid), { welcome: { enabled: false, description: '', channels: [] } }));

  await expect('member adds a server emoji (no Manage server)', false, () => setDoc(doc(B.db, 'servers', sid, 'emojis', 'x'), { name: 'cat', data: 'data:image/webp;base64,AAAA', by: B.uid, createdAt: serverTimestamp() }));
  await expect('owner adds a server emoji', true, () => setDoc(doc(A.db, 'servers', sid, 'emojis', 'x'), { name: 'cat', data: 'data:image/webp;base64,AAAA', by: A.uid, createdAt: serverTimestamp() }));
  await expect('outsider reads server emoji', false, () => getDocs(collection(X.db, 'servers', sid, 'emojis')));

  // polls
  const pref = doc(collection(A.db, 'servers', sid, 'channels', 'c', 'messages'));
  await expect('post a poll', true, () => setDoc(pref, { ...msg(A.uid), content: '', poll: { q: 'Q?', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], multi: false, endsAt: Timestamp.fromMillis(Date.now() + 3600000) } }));
  await expect('poll lasting a year', false, () => setDoc(doc(collection(A.db, 'servers', sid, 'channels', 'c', 'messages')), { ...msg(A.uid), content: '', poll: { q: 'Q?', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], multi: false, endsAt: Timestamp.fromMillis(Date.now() + 365 * 86400000) } }));
  await expect('vote', true, () => setDoc(doc(B.db, pref.path, 'votes', B.uid), { choices: ['b'], at: serverTimestamp() }));
  await expect("vote as someone else", false, () => setDoc(doc(B.db, pref.path, 'votes', A.uid), { choices: ['a'], at: serverTimestamp() }));
  await expect('sticker message', true, () => setDoc(doc(collection(A.db, 'servers', sid, 'channels', 'c', 'messages')), { ...msg(A.uid), content: '', sticker: '1f602' }));
  await expect('sticker with a strange code', false, () => setDoc(doc(collection(A.db, 'servers', sid, 'channels', 'c', 'messages')), { ...msg(A.uid), content: '', sticker: '../../x' }));
  await expect('GIF from a non-https address', false, () => setDoc(doc(collection(A.db, 'servers', sid, 'channels', 'c', 'messages')), { ...msg(A.uid), content: '', gif: { url: 'http://x.y/a.gif', w: 1, h: 1 } }));
  console.log(`${pass} ok, ${bad} wrong`);
  process.exit(0);
})();
