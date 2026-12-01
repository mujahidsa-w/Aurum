// Rules for the Vexo 2.0 features: disappearing DMs, send later, moments, levels,
// focus modes and watch together.
const r = require('module').createRequire(require('path').join(__dirname, '../../package.json'));
const { initializeApp } = r('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } = r('firebase/auth');
const { getFirestore, connectFirestoreEmulator, doc, setDoc, updateDoc, deleteDoc, getDocs, collection, query, where, serverTimestamp, setLogLevel, arrayUnion, Timestamp, writeBatch } = r('firebase/firestore');
setLogLevel('silent');
const tag = Date.now().toString(36).slice(-5);
async function user(name) {
  const app = initializeApp({ apiKey: 'x', projectId: 'vexo-3d60f' }, name + tag);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const { user } = await createUserWithEmailAndPassword(auth, `${name}${tag}@t.dev`, 'secret123');
  const b = writeBatch(db);
  b.set(doc(db, 'usernames', `${name}_${tag}`), { uid: user.uid });
  b.set(doc(db, 'users', user.uid), { username: `${name}_${tag}`, displayName: name, avatar: null, banner: null, bannerColor: '#333333', about: '', pronouns: '', status: 'online', customStatus: '', afk: false, lastActive: serverTimestamp(), createdAt: serverTimestamp() });
  await b.commit();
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
  const A = await user('a'), B = await user('b'), X = await user('x');
  const dmId = [A.uid, B.uid].sort().join('_');
  await setDoc(doc(A.db, 'dms', dmId), { type: 'dm', members: [A.uid, B.uid].sort(), ownerId: A.uid, name: '', icon: null, createdAt: serverTimestamp(), lastMessageAt: serverTimestamp(), lastMessageBy: A.uid });

  // ---------- disappearing messages ----------
  await expect('turn on disappearing messages with a note', true, async () => {
    const w = writeBatch(A.db);
    w.update(doc(A.db, 'dms', dmId), { ttl: 3600 });
    w.set(doc(collection(A.db, 'dms', dmId, 'messages')), msg(A.uid, { content: '3600', kind: 'ttl' }));
    await w.commit();
  });
  await expect('an odd duration', false, () => updateDoc(doc(A.db, 'dms', dmId), { ttl: 5 }));
  await expect('a message that keeps forever while it is on', false, () => setDoc(doc(collection(B.db, 'dms', dmId, 'messages')), msg(B.uid)));
  await expect('a message with the right time', true, () => setDoc(doc(B.db, 'dms', dmId, 'messages', 'm1'), msg(B.uid, { ttl: 3600 })));
  await expect("delete someone else's message before its time", false, () => deleteDoc(doc(A.db, 'dms', dmId, 'messages', 'm1')));
  await expect('a note that lies about the duration', false, () => setDoc(doc(collection(A.db, 'dms', dmId, 'messages')), msg(A.uid, { content: '60', kind: 'ttl' })));
  const S = doc(collection(A.db, 'servers'));
  const sid = S.id;
  const sb = writeBatch(A.db);
  sb.set(S, { name: 'S', icon: null, ownerId: A.uid, description: '', public: false, createdAt: serverTimestamp(), roles: {}, permRoles: {}, categories: [], memberCount: 1 });
  sb.set(doc(A.db, 'servers', sid, 'members', A.uid), { uid: A.uid, roles: [], nick: '', joinedAt: serverTimestamp(), via: 'owner' });
  await sb.commit();
  await setDoc(doc(A.db, 'servers', sid, 'channels', 'c'), { name: 'c', type: 'text', topic: '', categoryId: null, position: 0 });
  await setDoc(doc(A.db, 'servers', sid, 'channels', 'v'), { name: 'v', type: 'voice', topic: '', categoryId: null, position: 1 });
  await expect('disappearing messages in a space room', false, () => setDoc(doc(collection(A.db, 'servers', sid, 'channels', 'c', 'messages')), msg(A.uid, { ttl: 3600 })));

  // ---------- send later ----------
  const sched = (uid, basePath, extra = {}) => ({ authorId: uid, basePath, target: {}, content: 'later', mentions: [], mentionsEveryone: false, snippet: 'later', sendAt: Timestamp.fromMillis(Date.now() + 3600000), createdAt: serverTimestamp(), ...extra });
  await expect('schedule a DM', true, () => setDoc(doc(A.db, 'scheduled', `s1${tag}`), sched(A.uid, `dms/${dmId}`)));
  await expect('schedule in a space you are in', true, () => setDoc(doc(A.db, 'scheduled', `s2${tag}`), sched(A.uid, `servers/${sid}/channels/c`)));
  await expect('schedule into a DM you are not in', false, () => setDoc(doc(X.db, 'scheduled', `s3${tag}`), sched(X.uid, `dms/${dmId}`)));
  await expect('schedule into a space you are not in', false, () => setDoc(doc(X.db, 'scheduled', `s4${tag}`), sched(X.uid, `servers/${sid}/channels/c`)));
  await expect('schedule in the past', false, () => setDoc(doc(A.db, 'scheduled', `s5${tag}`), sched(A.uid, `dms/${dmId}`, { sendAt: Timestamp.fromMillis(Date.now() - 60000) })));
  await expect('schedule as someone else', false, () => setDoc(doc(X.db, 'scheduled', `s6${tag}`), sched(A.uid, `dms/${dmId}`)));
  await expect('read your own scheduled messages', true, () => getDocs(query(collection(A.db, 'scheduled'), where('authorId', '==', A.uid))));
  await expect("read someone else's", false, () => getDocs(query(collection(X.db, 'scheduled'), where('authorId', '==', A.uid))));

  // ---------- moments ----------
  const moment = (uid, extra = {}) => ({ authorId: uid, text: 'hello', bg: 1, image: null, thumb: null, createdAt: serverTimestamp(), seenBy: [], ...extra });
  await expect('post a moment for friends', true, () => setDoc(doc(A.db, 'users', A.uid, 'moments', 'm1'), moment(A.uid)));
  await expect("post into someone else's moments", false, () => setDoc(doc(X.db, 'users', A.uid, 'moments', 'mx'), moment(X.uid)));
  await expect('a stranger reads them', false, () => getDocs(collection(X.db, 'users', A.uid, 'moments')));
  await setDoc(doc(A.db, 'users', A.uid, 'relationships', B.uid), { type: 'friend', since: serverTimestamp() });
  await expect('a friend reads them', true, () => getDocs(collection(B.db, 'users', A.uid, 'moments')));
  await expect('a friend marks one seen', true, () => updateDoc(doc(B.db, 'users', A.uid, 'moments', 'm1'), { seenBy: arrayUnion(B.uid) }));
  await expect('a friend marks someone else as having seen it', false, () => updateDoc(doc(B.db, 'users', A.uid, 'moments', 'm1'), { seenBy: arrayUnion(X.uid) }));
  await expect('a friend edits the text', false, () => updateDoc(doc(B.db, 'users', A.uid, 'moments', 'm1'), { text: 'changed' }));
  await expect('a moment for a space you are in', true, () => setDoc(doc(A.db, 'servers', sid, 'moments', 'm1'), moment(A.uid)));
  await expect('a moment for a space you are not in', false, () => setDoc(doc(X.db, 'servers', sid, 'moments', 'mx'), moment(X.uid)));
  await expect('an empty moment', false, () => setDoc(doc(A.db, 'users', A.uid, 'moments', 'm2'), moment(A.uid, { text: '' })));

  // ---------- levels ----------
  await setDoc(doc(A.db, 'wallets', A.uid), { coins: 0, daily: 0, streak: 0, day: 0, msgs: 0, lastMsgAt: Timestamp.fromMillis(0), reacted: [], claimed: {}, done: [], owned: [], act: 'new' });
  await expect('a level higher than the coins earned', false, () => updateDoc(doc(A.db, 'users', A.uid), { xp: 5000 }));
  const day = Math.floor(Date.now() / 86400000);
  await expect('check in counts toward the level', true, () => updateDoc(doc(A.db, 'wallets', A.uid), { coins: 20, earned: 20, daily: day, streak: 1, act: 'checkin' }));
  await expect('check in that inflates the level', false, async () => {
    await setDoc(doc(B.db, 'wallets', B.uid), { coins: 0, daily: 0, streak: 0, day: 0, msgs: 0, lastMsgAt: Timestamp.fromMillis(0), reacted: [], claimed: {}, done: [], owned: [], act: 'new' });
    await updateDoc(doc(B.db, 'wallets', B.uid), { coins: 20, earned: 9000, daily: day, streak: 1, act: 'checkin' });
  });
  await expect('copy the level to the profile', true, () => updateDoc(doc(A.db, 'users', A.uid), { xp: 20, streak: 1, streakDay: day }));
  await expect('a longer streak than the wallet', false, () => updateDoc(doc(A.db, 'users', A.uid), { streak: 30, streakDay: day }));

  // ---------- focus modes ----------
  await expect('save two focus modes', true, () => updateDoc(doc(A.db, 'users', A.uid), { focus: [{ id: 'a', name: 'Study', from: 960, to: 1200, days: [0, 1], dms: true, on: true }, { id: 'b', name: 'Sleep', from: 0, to: 480, days: [0], dms: false, on: true }], tz: 'Asia/Amman' }));
  await expect('more than four focus modes', false, () => updateDoc(doc(A.db, 'users', A.uid), { focus: [1, 2, 3, 4, 5].map((i) => ({ id: `f${i}` })) }));

  // ---------- watch together ----------
  const watch = (uid, extra = {}) => ({ videoId: 'dQw4w9WgXcQ', title: 'T', playing: true, pos: 0, at: Date.now(), by: uid, queue: [], ...extra });
  await expect('start a video in a voice room', true, () => setDoc(doc(A.db, 'servers', sid, 'channels', 'v', 'watch', 'state'), watch(A.uid)));
  await expect('in a text room', false, () => setDoc(doc(A.db, 'servers', sid, 'channels', 'c', 'watch', 'state'), watch(A.uid)));
  await expect('as someone outside the space', false, () => setDoc(doc(X.db, 'servers', sid, 'channels', 'v', 'watch', 'state'), watch(X.uid)));
  await expect('a video id that is not YouTube', false, () => setDoc(doc(A.db, 'servers', sid, 'channels', 'v', 'watch', 'state'), watch(A.uid, { videoId: 'javascript:x' })));

  console.log(`${pass} ok, ${bad} wrong`);
  process.exit(0);
})();
