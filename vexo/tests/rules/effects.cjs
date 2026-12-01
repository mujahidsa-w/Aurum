// Shop effects: only worn after paying the right price.
const r = require('module').createRequire(require('path').join(__dirname, '../../package.json'));
const { initializeApp } = r('firebase/app');
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } = r('firebase/auth');
const { getFirestore, connectFirestoreEmulator, doc, setDoc, updateDoc, writeBatch, serverTimestamp, Timestamp, setLogLevel } = r('firebase/firestore');
setLogLevel('silent');
const tag = Date.now().toString(36).slice(-5);
let pass = 0, bad = 0;
const expect = async (label, ok, fn) => {
  let res = true, m = '';
  try { await fn(); } catch (e) { res = false; m = e.code || e.message; }
  if (res === ok) { pass++; console.log('ok  ', label); } else { bad++; console.log('BAD ', label, ok ? 'should pass' : 'should be refused', m); }
};
(async () => {
  const app = initializeApp({ apiKey: 'x', projectId: 'vexo-3d60f' }, 'fx' + tag);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const { user } = await createUserWithEmailAndPassword(auth, `fx${tag}@t.dev`, 'secret123');
  const uid = user.uid;
  const b = writeBatch(db);
  b.set(doc(db, 'usernames', `fx_${tag}`), { uid });
  b.set(doc(db, 'users', uid), { username: `fx_${tag}`, displayName: 'Fx', avatar: null, banner: null, bannerColor: '#333333', about: '', pronouns: '', status: 'online', customStatus: '', afk: false, lastActive: serverTimestamp(), createdAt: serverTimestamp() });
  await b.commit();
  const W = doc(db, 'wallets', uid);
  await setDoc(W, { coins: 0, daily: 0, streak: 0, day: 0, msgs: 0, lastMsgAt: Timestamp.fromMillis(0), reacted: [], claimed: {}, done: [], owned: [], act: 'new' });
  const cos = (extra) => ({ cosmetics: { frame: '', theme: '', name: '', badge: '', effect: '', aura: '', ...extra } });
  await expect('wear an effect not bought', false, () => updateDoc(doc(db, 'users', uid), cos({ effect: 'effect_stars' })));
  await expect('wear a background not bought', false, () => updateDoc(doc(db, 'users', uid), cos({ aura: 'aura_waves' })));
  await expect('buy Stardust without the coins', false, () => updateDoc(W, { coins: -1500, owned: ['effect_stars'], item: 'effect_stars', act: 'buy' }));
  await expect('buy the lion without the coins', false, () => updateDoc(W, { coins: -6000, owned: ['effect_lion'], item: 'effect_lion', act: 'buy' }));
  // Badges: the best streak can only follow real check-ins.
  const t = Math.floor(Date.now() / 86400000);
  await expect('a check-in that claims a longer best streak', false, () => updateDoc(W, { coins: 20, earned: 20, daily: t, streak: 1, best: 9, act: 'checkin' }));
  await expect('a check-in that records the best streak', true, () => updateDoc(W, { coins: 20, earned: 20, daily: t, streak: 1, best: 1, act: 'checkin' }));
  await expect('raise the best streak without checking in', false, () => updateDoc(W, { best: 40, act: 'checkin' }));
  await expect('the profile shows the real best streak', true, () => updateDoc(doc(db, 'users', uid), { bestStreak: 1 }));
  await expect('the profile claims a longer best streak', false, () => updateDoc(doc(db, 'users', uid), { bestStreak: 50 }));
  await expect('the profile best streak is a number', false, () => updateDoc(doc(db, 'users', uid), { bestStreak: 'lots' }));
  console.log('   (the rest needs coins, given by an admin in the browser test)');
  console.log(`${pass} ok, ${bad} wrong`);
  process.exit(0);
})();
