// Tests for the push sender. Needs the Firebase emulators (auth + firestore):
//   firebase emulators:start --only auth,firestore --project vexo-3d60f
//   node push/test.mjs
import http from 'node:http';
import assert from 'node:assert/strict';

const worker = await import('./worker.js');
const realFetch = globalThis.fetch;
const b64url = (buf) => Buffer.from(buf).toString('base64url');
const enc = new TextEncoder();
let pass = 0;
const ok = (name) => {
  pass++;
  console.log('PASS', name);
};
const rsa = () => crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);

// ---------- signatures ----------
{
  const kp = await rsa();
  const pkcs8 = Buffer.from(await crypto.subtle.exportKey('pkcs8', kp.privateKey)).toString('base64');
  const pem = `-----BEGIN PRIVATE KEY-----\n${pkcs8.match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----\n`;
  const sa = { project_id: 'vexo-3d60f', private_key_id: 'abc', private_key: pem, client_email: 'push@vexo-3d60f.iam.gserviceaccount.com' };
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), 'https://oauth2.googleapis.com/token');
    const [h, p, s] = new URLSearchParams(init.body).get('assertion').split('.');
    assert.ok(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', kp.publicKey, Buffer.from(s, 'base64url'), enc.encode(`${h}.${p}`)));
    assert.match(JSON.parse(Buffer.from(p, 'base64url')).scope, /firebase\.messaging/);
    return new Response(JSON.stringify({ access_token: 'ya29.test', expires_in: 3599 }));
  };
  assert.equal(await worker.accessToken({ FIREBASE_SERVICE_ACCOUNT: JSON.stringify(sa) }), 'ya29.test');
  ok('service account token is signed and exchanged');

  const gk = await rsa();
  const jwk = { ...(await crypto.subtle.exportKey('jwk', gk.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  globalThis.fetch = async () => new Response(JSON.stringify({ keys: [jwk] }), { headers: { 'cache-control': 'max-age=20000' } });
  const now = Math.floor(Date.now() / 1000);
  const sign = async (claims, kid = 'k1', key = gk.privateKey) => {
    const u = `${b64url(JSON.stringify({ alg: 'RS256', kid }))}.${b64url(JSON.stringify(claims))}`;
    return `${u}.${b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(u)))}`;
  };
  const good = { iss: 'https://securetoken.google.com/vexo-3d60f', aud: 'vexo-3d60f', sub: 'user1', iat: now - 10, exp: now + 3000 };
  assert.equal(await worker.verifyIdToken(await sign(good), {}), 'user1');
  const forged = (await sign(good)).split('.');
  forged[1] = b64url(JSON.stringify({ ...good, sub: 'someone-else' }));
  await assert.rejects(worker.verifyIdToken(forged.join('.'), {}), /bad-signature/);
  await assert.rejects(worker.verifyIdToken(await sign({ ...good, aud: 'other' }), {}), /wrong-project/);
  await assert.rejects(worker.verifyIdToken(await sign({ ...good, exp: now - 5 }), {}), /expired/);
  await assert.rejects(worker.verifyIdToken(await sign(good, 'k1', kp.privateKey), {}), /bad-signature/);
  ok('ID tokens: valid accepted; forged, wrong project, expired and wrong signer rejected');
  globalThis.fetch = realFetch;
}
assert.equal(worker.plain('hi **there** <@abc> ||secret|| [site](https://x.y)'), 'hi there @… ▒▒▒ site');
ok('plain text snippet');

// ---------- with the emulators ----------
const FS = 'http://127.0.0.1:8080/v1/projects/vexo-3d60f/databases/(default)/documents';
const toValue = (v) => {
  if (v === null) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (typeof v === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return { integerValue: String(v) };
  return { stringValue: String(v) };
};
const put = async (path, data) => {
  const r = await fetch(`${FS}/${path}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: toValue(data).mapValue.fields }) });
  assert.ok(r.ok, `seed ${path}: ${await r.text()}`);
};
const get = async (path) => {
  const r = await fetch(`${FS}/${path}`, { headers: { Authorization: 'Bearer owner' } });
  return r.ok ? worker.fieldsOf((await r.json()).fields) : null;
};
const signUp = async (email) => {
  const r = await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'secret123', returnSecureToken: true }) })).json();
  return { uid: r.localId, token: r.idToken };
};
const sfx = Date.now().toString(36);
const A = await signUp(`a${sfx}@t.dev`);
const B = await signUp(`b${sfx}@t.dev`);
const C = await signUp(`c${sfx}@t.dev`);
const now = new Date();
await put(`users/${A.uid}`, { displayName: 'Ali', username: 'ali' });
await put(`users/${B.uid}`, { displayName: 'Bea', username: 'bea', status: 'online' });
await put(`users/${C.uid}`, { displayName: 'Cy', username: 'cy', status: 'dnd' });
const dm = `${A.uid}_${B.uid}`;
await put(`dms/${dm}`, { members: [A.uid, B.uid], type: 'dm', lastMessageBy: A.uid, lastSnippet: 'hello @Bea' });
await put(`dms/${dm}/messages/m1`, { authorId: A.uid, content: `hello <@${B.uid}>`, createdAt: now, kind: 'default' });
await put(`dms/${dm}/messages/m3`, { authorId: A.uid, content: 'again', createdAt: now, kind: 'default' });
await put(`dms/${dm}/messages/old`, { authorId: A.uid, content: 'old', createdAt: new Date(Date.now() - 600000), kind: 'default' });
await put(`dms/${dm}/messages/sys`, { authorId: A.uid, content: '', createdAt: now, kind: 'pin' });
await put(`pushTokens/${B.uid}`, {
  d: {
    dev1: { token: 'tokB-android', platform: 'android', lang: 'ar' },
    dev2: { token: 'tokB-web-open', platform: 'web', active: true, at: now },
    dev3: { token: 'tokB-web-gone', platform: 'web', active: false, at: now },
  },
});
await put(`pushTokens/${C.uid}`, { d: { x: { token: 'tokC', platform: 'android' } } });
await put('servers/S1', { name: 'Club' });
await put('servers/S1/channels/c1', { name: 'general' });
await put('servers/S1/channels/c1/messages/m2', { authorId: A.uid, content: `hey <@${B.uid}> <@${C.uid}> <@x>`, mentions: [B.uid, C.uid, 'x'], createdAt: now, kind: 'default', replyTo: null });
await put(`users/${B.uid}/inbox/m2`, { authorId: A.uid, snippet: 'hey @Bea @Cy @x' });
await put(`users/${C.uid}/inbox/m2`, { authorId: A.uid, snippet: 'hey @Bea @Cy @x' });

const sent = [];
const fcm = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const m = JSON.parse(body).message;
    sent.push(m);
    const gone = m.token === 'tokB-web-gone';
    res.writeHead(gone ? 404 : 200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(gone ? { error: { code: 404, status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } } : { name: 'm/1' }));
  });
});
await new Promise((r) => fcm.listen(9998, r));
const env = { EMULATOR: '1', FIRESTORE_URL: 'http://127.0.0.1:8080', FCM_URL: 'http://127.0.0.1:9998' };
const call = async (token, path) => {
  const res = await worker.default.fetch(new Request('https://push.test/notify', { method: 'POST', headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, body: JSON.stringify({ path }) }), env);
  return { status: res.status, body: await res.json() };
};

let r = await call(A.token, `dms/${dm}/messages/m1`);
assert.deepEqual(r.body, { sent: 1, failed: ['UNREGISTERED'], removed: 1 });
const android = sent.find((s) => s.token === 'tokB-android');
assert.equal(android.notification.title, 'Ali');
assert.equal(android.notification.body, 'hello @Bea');
assert.equal(android.data.url, `/channels/@me/${dm}`);
assert.equal(android.android.notification.icon, 'ic_stat_vexo');
assert.ok(!sent.some((s) => s.token === 'tokB-web-open'));
assert.deepEqual(Object.keys((await get(`pushTokens/${B.uid}`)).d).sort(), ['dev1', 'dev2']);
ok('DM: phone notified, open tab skipped, dead browser removed');
assert.equal((await call(A.token, `dms/${dm}/messages/m1`)).body.reason, 'already-sent');
assert.equal((await call(B.token, `dms/${dm}/messages/m3`)).status, 403);
ok("no repeats, and no pushes for someone else's message");

// a mention inside a thread
await put('servers/S1/threads/t1', { name: 'Plans', parentId: 'c1' });
await put('servers/S1/threads/t1/messages/m4', { authorId: A.uid, content: `see <@${B.uid}>`, mentions: [B.uid], createdAt: new Date(), kind: 'default', replyTo: null });
await put(`users/${B.uid}/inbox/m4`, { authorId: A.uid, snippet: 'see @Bea', threadId: 't1' });
sent.length = 0;
r = await call(A.token, 'servers/S1/threads/t1/messages/m4');
assert.equal(r.body.sent, 1, JSON.stringify(r.body));
assert.equal(sent[0].notification.title, 'Ali (Plans, Club)');
assert.equal(sent[0].data.url, '/channels/S1/c1/t/t1');
ok('thread mention: names the thread and opens it');

sent.length = 0;
r = await call(A.token, 'servers/S1/channels/c1/messages/m2');
assert.equal(r.body.sent, 1);
assert.equal(sent[0].notification.title, 'Ali (#general, Club)');
ok('server mention: only people with an inbox entry, Do Not Disturb respected');

assert.equal((await call(A.token, `dms/${dm}/messages/old`)).body.reason, 'too-old');
assert.equal((await call(A.token, `dms/${dm}/messages/sys`)).body.reason, 'system-message');
assert.equal((await call(A.token, 'users/x/inbox/y')).status, 400);
assert.equal((await call('', `dms/${dm}/messages/m3`)).status, 401);
ok('old, system, bad path and signed-out requests refused');

// incoming calls
sent.length = 0;
await put(`dms/${dm}`, { members: [A.uid, B.uid], type: 'dm', call: { by: A.uid, at: new Date(), video: true } });
r = await call(A.token, `dms/${dm}/call`);
assert.equal(r.body.sent, 1, JSON.stringify(r.body));
assert.equal(sent[0].notification.title, 'Ali');
assert.equal(sent[0].notification.body, 'مكالمة فيديو واردة', 'uses the phone language');
assert.equal((await call(A.token, `dms/${dm}/call`)).body.reason, 'already-sent');
assert.equal((await call(B.token, `dms/${dm}/call`)).body.reason, 'no-call');
ok('incoming call: rings the other phone in its language, once, only for the caller');

const turn = await worker.default.fetch(new Request('https://push.test/turn', { headers: { Authorization: `Bearer ${A.token}` } }), env);
assert.deepEqual(await turn.json(), { iceServers: [] });
assert.equal((await worker.default.fetch(new Request('https://push.test/turn'), env)).status, 401);
ok('relay servers: signed-in only, empty until set up');

// link previews
const page = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><html><head><title>Fallback &amp; title</title>
    <meta property="og:title" content="Vexo &#8212; chat">
    <meta name="description" content="Talk with friends">
    <meta property="og:image" content="/cover.png"><meta name="theme-color" content="#ff8a4c">
    </head><body>${'x'.repeat(5000)}</body></html>`);
});
await new Promise((r) => page.listen(9997, r));
const pv = await (await worker.default.fetch(new Request(`https://push.test/preview?url=${encodeURIComponent('http://127.0.0.1:9997/post')}`, { headers: { Authorization: `Bearer ${A.token}` } }), env)).json();
assert.equal(pv.title, 'Vexo — chat');
assert.equal(pv.description, 'Talk with friends');
assert.equal(pv.image, 'http://127.0.0.1:9997/cover.png');
assert.equal(pv.color, '#ff8a4c');
assert.equal((await worker.default.fetch(new Request(`https://push.test/preview?url=javascript:alert(1)`, { headers: { Authorization: `Bearer ${A.token}` } }), env)).status, 400);
assert.equal((await worker.default.fetch(new Request(`https://push.test/preview?url=${encodeURIComponent('http://localhost/x')}`, { headers: { Authorization: `Bearer ${A.token}` } }), { ...env, EMULATOR: '' })).status, 401);
page.close();
ok('link previews: title, description, picture and colour; bad links refused');

// focus modes and muted spaces
{
  const allDay = { tz: 'Asia/Amman', focus: [{ name: 'Sleep', from: 0, to: 1439, days: [0, 1, 2, 3, 4, 5, 6], dms: true }] };
  assert.equal(worker.wants(allDay, {}, { sid: 'S1' }), false, 'focus silences spaces');
  assert.equal(worker.wants(allDay, {}, { dm: true }), true, 'focus lets DMs through');
  assert.equal(worker.wants({ ...allDay, focus: [{ ...allDay.focus[0], dms: false }] }, {}, { dm: true }), false);
  assert.equal(worker.wants({ ...allDay, focus: [{ ...allDay.focus[0], on: false }] }, {}, { sid: 'S1' }), true, 'switched off');
  assert.equal(worker.wants({}, { muted: ['S1'] }, { sid: 'S1' }), false, 'muted space');
  assert.equal(worker.wants({}, { muted: ['S1'] }, { sid: 'S2' }), true);
  // 23:00 → 07:00 overnight, Mondays only, checked at a known moment (Tuesday 02:00 UTC)
  const night = { tz: 'UTC', focus: [{ from: 23 * 60, to: 7 * 60, days: [1], dms: false }] };
  assert.ok(worker.activeFocus(night, Date.parse('2026-12-01T02:00:00Z')), 'started Monday night');
  assert.equal(worker.activeFocus(night, Date.parse('2026-12-02T02:00:00Z')), null, 'not Tuesday night');
  ok('focus modes and muted spaces decide who gets a push');
}
await put(`userSettings/${B.uid}`, { muted: ['S1'] });
await put('servers/S1/channels/c1/messages/m5', { authorId: A.uid, content: `ping <@${B.uid}>`, mentions: [B.uid], createdAt: new Date(), kind: 'default', replyTo: null });
await put(`users/${B.uid}/inbox/m5`, { authorId: A.uid, snippet: 'ping @Bea' });
sent.length = 0;
r = await call(A.token, 'servers/S1/channels/c1/messages/m5');
assert.equal(r.body.sent, 0, JSON.stringify(r.body));
await put(`userSettings/${B.uid}`, { muted: [] });
ok('a muted space sends no push');

// send later
{
  const past = new Date(Date.now() - 1000);
  await put(`dms/${dm}`, { members: [A.uid, B.uid], type: 'dm', ttl: 3600 });
  await put('scheduled/s1', { authorId: A.uid, basePath: `dms/${dm}`, content: 'happy birthday!', snippet: 'happy birthday!', mentions: [], sendAt: past });
  await put('scheduled/s2', { authorId: C.uid, basePath: `dms/${dm}`, content: 'not my chat', mentions: [], sendAt: past });
  await put('servers/S1/members/' + A.uid, { uid: A.uid, roles: [] });
  await put('scheduled/s3', { authorId: A.uid, basePath: 'servers/S1/channels/c1', content: `later-${sfx} <@${B.uid}>`, snippet: 'later @Bea', mentions: [B.uid], sendAt: past });
  await put('scheduled/s4', { authorId: A.uid, basePath: 'servers/S1/channels/c1', content: 'not yet', mentions: [], sendAt: new Date(Date.now() + 3600000) });
  sent.length = 0;
  const res = await worker.sendDue(env);
  assert.deepEqual(res, { sent: 2, dropped: 1, skipped: 0 }, JSON.stringify(res));
  assert.equal(await get('scheduled/s1'), null);
  assert.equal(await get('scheduled/s2'), null, 'a message for a chat the author is not in is dropped');
  assert.ok(await get('scheduled/s4'), 'later ones wait');
  const listMsgs = async (p) => ((await (await fetch(`${FS}/${p}/messages?pageSize=300`, { headers: { Authorization: 'Bearer owner' } })).json()).documents || []).map((d) => worker.fieldsOf(d.fields));
  const dmMsg = (await listMsgs(`dms/${dm}`)).find((m) => m.content === 'happy birthday!');
  assert.ok(dmMsg && dmMsg.scheduled === true && dmMsg.authorId === A.uid && dmMsg.ttl === 3600 && dmMsg.createdAt > 0, JSON.stringify(dmMsg));
  assert.ok(!(await listMsgs(`dms/${dm}`)).some((m) => m.content === 'not my chat'));
  const chMsg = (await listMsgs('servers/S1/channels/c1')).find((m) => m.content.startsWith(`later-${sfx}`));
  assert.deepEqual(chMsg.mentions, [B.uid]);
  const inbox = ((await (await fetch(`${FS}/users/${B.uid}/inbox?pageSize=100`, { headers: { Authorization: 'Bearer owner' } })).json()).documents || []).map((d) => worker.fieldsOf(d.fields));
  assert.ok(inbox.some((i) => i.snippet === 'later @Bea' && i.channelId === 'c1'), 'mention reaches the inbox');
  assert.ok(sent.some((m) => m.token === 'tokB-android' && /happy birthday/.test(m.notification.body)), 'Bea gets the DM push');
  assert.ok(sent.some((m) => m.token === 'tokB-android' && m.notification.title === 'Ali (#general, Club)'), 'and the mention push');
  assert.deepEqual(await worker.sendDue(env), { sent: 0, dropped: 0, skipped: 0 }, 'nothing twice');
  ok('send later: due messages go out once, as their author, with pushes; others wait or are dropped');
}

// scheduled messages follow the room's rules
{
  const server = { ownerId: 'o', permRoles: { admin: ['ra'], manageMessages: ['rm'] } };
  const m = { roles: [] };
  assert.equal(worker.mayWrite(server, m, 'u', { type: 'text' }), true);
  assert.equal(worker.mayWrite(server, m, 'u', { type: 'text', locked: true }), false, 'locked');
  assert.equal(worker.mayWrite(server, { roles: ['rm'] }, 'u', { type: 'text', locked: true }), true, 'moderators write in locked rooms');
  assert.equal(worker.mayWrite(server, m, 'u', { type: 'text', view: 'admins' }), false, 'private');
  assert.equal(worker.mayWrite(server, { roles: ['ra'] }, 'u', { type: 'text', view: 'admins' }), true, 'admins see it');
  assert.equal(worker.mayWrite(server, { roles: ['r1'] }, 'u', { type: 'text', view: 'roles', viewRoles: ['r1'], send: 'roles', sendRoles: ['r2'] }), false, 'may see but not write');
  assert.equal(worker.mayWrite(server, { roles: [], timeoutUntil: Date.now() + 60000 }, 'u', { type: 'text' }), false, 'timed out');
  assert.equal(worker.mayWrite(server, m, 'o', { type: 'announcement' }), true, 'the owner announces');
  ok('scheduled messages: locked, private and timed-out rooms are skipped');
}

// the YouTube player page (watch together inside the apps)
{
  const res = await worker.default.fetch(new Request('https://push.test/yt?v=dQw4w9WgXcQ&t=42&tap=%3Cb%3ETap'), env);
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.equal(res.headers.get('x-frame-options'), null, 'it must be allowed in a frame');
  assert.match(html, /youtube\.com\/iframe_api/);
  assert.match(html, /"dQw4w9WgXcQ"/);
  assert.match(html, /start: 42/);
  assert.ok(!html.includes('<b>'), 'the button text is cleaned');
  const bad = await (await worker.default.fetch(new Request('https://push.test/yt?v=%22%3E%3Cscript%3E'), env)).text();
  assert.ok(!bad.includes('"><script>'), 'a bad video id is ignored');
  ok('YouTube player page: served for frames, video and start time set, input cleaned');
}

// ---------- coins bought with money (Lemon Squeezy webhook) ----------
{
  const FS = 'http://127.0.0.1:8080/v1/projects/vexo-3d60f/databases/(default)/documents';
  const uid = `buyer${Date.now().toString(36)}`;
  await realFetch(`${FS}/wallets/${uid}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { coins: { integerValue: '5' } } }) });
  const shop = { ...env, LEMON_SIGNING_SECRET: 'whsec_test', COIN_PACKS: JSON.stringify([{ coins: 550, price: '$4.99', url: 'https://vexo.lemonsqueezy.com/buy/abc', variant: 4242 }]) };
  const order = `o${Date.now()}`;
  const body = JSON.stringify({ meta: { event_name: 'order_created', custom_data: { uid } }, data: { id: order, attributes: { status: 'paid', test_mode: false, total_formatted: '$4.99', first_order_item: { variant_id: 4242 } } } });
  const hook = async (b, sig) => worker.default.fetch(new Request('https://push.test/lemon', { method: 'POST', headers: { 'X-Signature': sig }, body: b }), shop);
  globalThis.fetch = realFetch;
  assert.equal((await hook(body, 'deadbeef')).status, 401, 'a wrong signature is refused');
  const sig = await worker.hmacHex('whsec_test', body);
  const first = await (await hook(body, sig)).json();
  assert.equal(first.credited, 550, JSON.stringify(first));
  const again = await (await hook(body, sig)).json();
  assert.equal(again.duplicate, true, 'a retried webhook does not credit twice: ' + JSON.stringify(again));
  const w = await (await realFetch(`${FS}/wallets/${uid}`, { headers: { Authorization: 'Bearer owner' } })).json();
  assert.equal(w.fields.coins.integerValue, '555');
  assert.equal(w.fields.bought.integerValue, '550');
  const packs = await (await worker.default.fetch(new Request('https://push.test/coins'), shop)).json();
  assert.deepEqual(packs.packs, [{ coins: 550, price: '$4.99', url: 'https://vexo.lemonsqueezy.com/buy/abc' }]);
  ok('coin purchase: signed webhook credits the pack once; retries and bad signatures do nothing');
}

// ---------- coins bought with money (Gumroad ping) ----------
{
  const FS = 'http://127.0.0.1:8080/v1/projects/vexo-3d60f/databases/(default)/documents';
  const uid = `gbuyer${Date.now().toString(36)}`;
  await realFetch(`${FS}/wallets/${uid}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { coins: { integerValue: '5' } } }) });
  const shop = { ...env, GUMROAD_PING_KEY: 'k3y', COIN_PACKS: JSON.stringify([{ coins: 550, price: '$4.99', cents: 499, url: 'https://me.gumroad.com/l/abc' }]) };
  const ping = (key, fields) => worker.default.fetch(new Request(`https://push.test/gumroad?key=${key}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() }), shop);
  const sale = { sale_id: `S${Date.now()}`, price: '998', quantity: '2', currency: 'usd', product_permalink: 'abc', 'url_params[uid]': uid, test: 'false' };
  assert.equal((await ping('nope', sale)).status, 401, 'a wrong key is refused');
  const first = await (await ping('k3y', sale)).json();
  assert.equal(first.credited, 1100, JSON.stringify(first));
  assert.equal((await (await ping('k3y', sale)).json()).duplicate, true, 'a repeated ping does not credit twice');
  const odd = await (await ping('k3y', { ...sale, sale_id: `T${Date.now()}`, price: '300', quantity: '1' })).json();
  assert.equal(odd.credited, 300, 'another amount: 100 coins a dollar');
  assert.equal((await (await ping('k3y', { ...sale, sale_id: `U${Date.now()}`, test: 'true' })).json()).ignored, 'test');
  const w = await (await realFetch(`${FS}/wallets/${uid}`, { headers: { Authorization: 'Bearer owner' } })).json();
  assert.equal(w.fields.coins.integerValue, '1405');
  ok('coin purchase (Gumroad): the ping with the key credits the right coins once; tests and wrong keys do nothing');
}

// ---------- reels on S3-compatible storage (Backblaze B2) ----------
{
  // The AWS documentation's own example (GET object with a range) must sign the same.
  const h = await worker.signS3({ method: 'GET', host: 'examplebucket.s3.amazonaws.com', path: '/test.txt', headers: { range: 'bytes=0-9' }, keyId: 'AKIAIOSFODNN7EXAMPLE', secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', region: 'us-east-1', date: new Date('2013-05-24T00:00:00Z') });
  assert.ok(h.authorization.endsWith('Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41'), h.authorization);
  // A small stand-in for the bucket: multipart upload and ranged reads.
  
  const objects = new Map();
  const uploads = new Map();
  const srv = http.createServer(async (rq, rs) => {
    const chunks = [];
    for await (const c of rq) chunks.push(c);
    const body = Buffer.concat(chunks);
    if (!/^AWS4-HMAC-SHA256 Credential=kid\//.test(rq.headers.authorization || '')) return rs.writeHead(403).end('<Error/>');
    const u = new URL(rq.url, 'http://x');
    const key = decodeURIComponent(u.pathname.replace(/^\/vibe-reels\//, ''));
    if (rq.method === 'POST' && u.searchParams.has('uploads')) {
      uploads.set('U1', { type: rq.headers['content-type'], parts: {} });
      return rs.end('<InitiateMultipartUploadResult><UploadId>U1</UploadId></InitiateMultipartUploadResult>');
    }
    if (rq.method === 'PUT') {
      uploads.get(u.searchParams.get('uploadId')).parts[u.searchParams.get('partNumber')] = body;
      return rs.writeHead(200, { ETag: `"e${u.searchParams.get('partNumber')}"` }).end();
    }
    if (rq.method === 'POST') {
      const up = uploads.get(u.searchParams.get('uploadId'));
      const nums = [...body.toString().matchAll(/<PartNumber>(\d+)<\/PartNumber>/g)].map((m) => m[1]);
      objects.set(key, { data: Buffer.concat(nums.map((n) => up.parts[n])), type: up.type });
      return rs.end('<CompleteMultipartUploadResult/>');
    }
    const o = objects.get(key);
    if (!o) return rs.writeHead(404).end();
    const m = /bytes=(\d+)-(\d*)/.exec(rq.headers.range || '');
    if (m) {
      const a = Number(m[1]);
      const b = m[2] ? Number(m[2]) : o.data.length - 1;
      return rs.writeHead(206, { 'Content-Type': o.type, 'Content-Range': `bytes ${a}-${b}/${o.data.length}`, 'Content-Length': b - a + 1 }).end(o.data.subarray(a, b + 1));
    }
    rs.writeHead(200, { 'Content-Type': o.type, 'Content-Length': o.data.length }).end(o.data);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  globalThis.fetch = realFetch;
  const b2 = { S3_ENDPOINT: 's3.us-east-005.backblazeb2.com', S3_BASE: `http://127.0.0.1:${srv.address().port}`, S3_BUCKET: 'vibe-reels', S3_KEY_ID: 'kid', S3_SECRET: 'sec' };
  const bucket = worker.s3Bucket(b2);
  const key = 'reels/abcdefgh/0123456789abcdef.mp4';
  const { uploadId } = await bucket.createMultipartUpload(key, { httpMetadata: { contentType: 'video/mp4' } });
  const up = bucket.resumeMultipartUpload(key, uploadId);
  const p1 = await up.uploadPart(1, new TextEncoder().encode('hello '));
  const p2 = await up.uploadPart(2, new TextEncoder().encode('world!'));
  await up.complete([p1, p2]);
  const res = await worker.default.fetch(new Request(`https://push.test/reels/v/${key}`, { headers: { Range: 'bytes=6-10' } }), { ...env, ...b2 });
  assert.equal(res.status, 206);
  assert.equal(await res.text(), 'world');
  assert.equal(res.headers.get('content-range'), 'bytes 6-10/12');
  const all = await worker.default.fetch(new Request(`https://push.test/reels/v/${key}`), { ...env, ...b2 });
  assert.equal(await all.text(), 'hello world!');
  assert.equal(all.headers.get('content-type'), 'video/mp4');
  const chk = await (await worker.default.fetch(new Request('https://push.test/reels/check'), { ...env, ...b2 })).json();
  assert.equal(chk.ok, true, JSON.stringify(chk));
  srv.close();
  ok('reels on Backblaze B2 (S3): signed like AWS, uploaded in parts, played with ranges');
}

fcm.close();
console.log(`\n${pass} checks passed`);
