// Rules for moderation: who can see and write in a room, locks, slowmode, timeouts,
// moderation notes and the moderation log.
const r = require('module').createRequire(require('path').join(__dirname, '../../package.json'));
const { initializeApp } = r('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } = r('firebase/auth');
const { getFirestore, connectFirestoreEmulator, doc, setDoc, updateDoc, getDocs, collection, query, where, serverTimestamp, setLogLevel, Timestamp, writeBatch, addDoc } = r('firebase/firestore');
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
const msg = (uid, extra = {}) => ({ authorId: uid, content: 'hi', createdAt: serverTimestamp(), editedAt: 0, replyTo: null, attachments: [], reactions: {}, mentions: [], mentionsEveryone: false, pinned: false, kind: 'default', ...extra });

(async () => {
  const O = await user('o'), B = await user('b'), C = await user('c');
  const S = doc(collection(O.db, 'servers'));
  const sid = S.id;
  const b0 = writeBatch(O.db);
  b0.set(S, { name: 'S', icon: null, ownerId: O.uid, description: '', public: true, createdAt: serverTimestamp(), roles: { r1: { name: 'Team', color: '#ff0000', position: 1, hoist: false, perms: [] } }, permRoles: {}, categories: [], memberCount: 1 });
  b0.set(doc(O.db, 'servers', sid, 'members', O.uid), { uid: O.uid, roles: [], nick: '', joinedAt: serverTimestamp(), via: 'owner' });
  await b0.commit();
  const room = (id, extra = {}) => setDoc(doc(O.db, 'servers', sid, 'channels', id), { name: id, type: 'text', topic: '', categoryId: null, position: 0, ...extra });
  await room('pub');
  await room('secret', { view: 'admins' });
  await room('team', { view: 'roles', viewRoles: ['r1'] });
  await room('locked', { locked: true });
  await room('slow', { slowmode: 30 });
  await room('talk', { send: 'roles', sendRoles: ['r1'] });
  await setDoc(doc(B.db, 'servers', sid, 'members', B.uid), { uid: B.uid, roles: [], nick: '', joinedAt: serverTimestamp(), via: 'public' });
  await setDoc(doc(C.db, 'servers', sid, 'members', C.uid), { uid: C.uid, roles: [], nick: '', joinedAt: serverTimestamp(), via: 'public' });
  await updateDoc(doc(O.db, 'servers', sid, 'members', C.uid), { roles: ['r1'] });
  const send = (U, cid, extra) => setDoc(doc(collection(U.db, 'servers', sid, 'channels', cid, 'messages')), msg(U.uid, extra));
  const read = (U, cid) => getDocs(collection(U.db, 'servers', sid, 'channels', cid, 'messages'));

  // seeing
  await expect('a member reads an open room', true, () => read(B, 'pub'));
  await expect('a member reads an admins-only room', false, () => read(B, 'secret'));
  await expect('the owner reads it', true, () => read(O, 'secret'));
  await expect('without the role, a roles-only room', false, () => read(B, 'team'));
  await expect('with the role, a roles-only room', true, () => read(C, 'team'));
  await expect('writing where you cannot see', false, () => send(B, 'secret'));
  await expect('typing where you cannot see', false, () => setDoc(doc(B.db, 'servers', sid, 'channels', 'secret', 'typing', B.uid), { at: Date.now() }));
  const th = (p) => ({ name: 'T', parentId: p, messageId: null, createdBy: O.uid, createdAt: serverTimestamp(), lastMessageAt: serverTimestamp(), lastMessageBy: O.uid, count: 0, archived: false, forum: false, snippet: 'private words', tags: [] });
  await setDoc(doc(O.db, 'servers', sid, 'threads', 'tp'), th('pub'));
  await setDoc(doc(O.db, 'servers', sid, 'threads', 'ts'), th('secret'));
  await expect("threads of a room you can see", true, () => getDocs(query(collection(B.db, 'servers', sid, 'threads'), where('parentId', '==', 'pub'))));
  await expect("threads of a hidden room (titles and first lines)", false, () => getDocs(query(collection(B.db, 'servers', sid, 'threads'), where('parentId', '==', 'secret'))));

  // writing
  await expect('write in an open room', true, () => send(B, 'pub'));
  await expect('write in a locked room', false, () => send(B, 'locked'));
  await expect('the owner writes in a locked room', true, () => send(O, 'locked'));
  await expect('write where only a role may write, without it', false, () => send(B, 'talk'));
  await expect('…and with it', true, () => send(C, 'talk'));
  await expect('a member locks a room', false, () => updateDoc(doc(B.db, 'servers', sid, 'channels', 'pub'), { locked: true }));

  // slowmode
  const slowSend = (U) => {
    const w = writeBatch(U.db);
    w.set(doc(collection(U.db, 'servers', sid, 'channels', 'slow', 'messages')), msg(U.uid));
    w.set(doc(U.db, 'servers', sid, 'channels', 'slow', 'slow', U.uid), { at: serverTimestamp() });
    return w.commit();
  };
  await expect('slowmode: first message', true, () => slowSend(B));
  await expect('slowmode: again right away', false, () => slowSend(B));
  await expect('slowmode: skipping the bookkeeping', false, () => send(C, 'slow'));
  await expect('slowmode: the owner does not wait', true, () => send(O, 'slow'));

  // timeouts
  const until = Timestamp.fromMillis(Date.now() + 600000);
  await expect('a member times someone out', false, () => updateDoc(doc(C.db, 'servers', sid, 'members', B.uid), { timeoutUntil: until }));
  await expect('the owner times out a member', true, () => updateDoc(doc(O.db, 'servers', sid, 'members', B.uid), { timeoutUntil: until }));
  await expect('timed out: cannot write', false, () => send(B, 'pub'));
  await expect('timed out: cannot lift it yourself', false, () => updateDoc(doc(B.db, 'servers', sid, 'members', B.uid), { timeoutUntil: null }));
  await expect('the owner lifts it', true, () => updateDoc(doc(O.db, 'servers', sid, 'members', B.uid), { timeoutUntil: null }));
  await expect('writing again', true, () => send(B, 'pub'));
  await expect('a timeout longer than 28 days', false, () => updateDoc(doc(O.db, 'servers', sid, 'members', B.uid), { timeoutUntil: Timestamp.fromMillis(Date.now() + 40 * 86400000) }));

  // moderation notes and the log
  await expect('a member fakes a moderation note', false, () => send(B, 'pub', { kind: 'mod', content: '{"a":"ban"}' }));
  await expect('the owner leaves one', true, () => send(O, 'pub', { kind: 'mod', content: '{"a":"lock"}' }));
  const entry = (U) => ({ by: U.uid, action: 'lock', target: null, detail: '{"a":"lock"}', room: 'pub', at: serverTimestamp() });
  await expect('the owner writes the log', true, () => addDoc(collection(O.db, 'servers', sid, 'audit'), entry(O)));
  await expect('a member writes the log', false, () => addDoc(collection(B.db, 'servers', sid, 'audit'), entry(B)));
  await expect('a member reads the log', false, () => getDocs(collection(B.db, 'servers', sid, 'audit')));
  await expect('the owner reads the log', true, () => getDocs(collection(O.db, 'servers', sid, 'audit')));
  await expect("the owner changes someone's nickname", true, () => updateDoc(doc(O.db, 'servers', sid, 'members', B.uid), { nick: 'Bee' }));
  await expect("a member changes someone else's nickname", false, () => updateDoc(doc(C.db, 'servers', sid, 'members', B.uid), { nick: 'X' }));
  await expect('clear: the owner deletes a member message', true, async () => {
    const qs = await getDocs(collection(O.db, 'servers', sid, 'channels', 'pub', 'messages'));
    const w = writeBatch(O.db);
    qs.docs.forEach((d) => w.delete(d.ref));
    await w.commit();
  });
  await expect('send later into a room you cannot write in', false, () =>
    setDoc(doc(B.db, 'scheduled', `x${tag}`), { authorId: B.uid, basePath: `servers/${sid}/channels/locked`, target: {}, content: 'later', mentions: [], mentionsEveryone: false, snippet: 'later', sendAt: Timestamp.fromMillis(Date.now() + 3600000), createdAt: serverTimestamp() }),
  );

  console.log(`${pass} ok, ${bad} wrong`);
  process.exit(0);
})();
