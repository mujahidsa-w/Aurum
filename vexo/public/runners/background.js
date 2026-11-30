// Vexo background checker. iOS runs this now and then while the app is closed
// (it decides how often; usually every 15 minutes or more, and never after the
// app is swiped away). It looks for new mentions and direct messages and shows
// a notification for each.

var API_KEY = 'AIzaSyDIQrFRH6heFVDhSYk13oAGU2M7W3t00ns';
var DOCS = 'https://firestore.googleapis.com/v1/projects/vexo-3d60f/databases/(default)/documents';

function kv(key) {
  try {
    var r = CapacitorKV.get(key);
    return r && r.value ? r.value : '';
  } catch (e) {
    return '';
  }
}

function str(f, name) {
  return f && f[name] && f[name].stringValue ? f[name].stringValue : '';
}

function time(f, name) {
  if (!f || !f[name]) return 0;
  if (f[name].timestampValue) return Date.parse(f[name].timestampValue) || 0;
  if (f[name].integerValue) return Number(f[name].integerValue) || 0;
  return 0;
}

// The app signs the checker in (or out) while it is open.
addEventListener('vexoAuth', function (resolve, reject, args) {
  try {
    if (args && args.refreshToken && args.uid) {
      CapacitorKV.set('refresh', String(args.refreshToken));
      CapacitorKV.set('uid', String(args.uid));
      CapacitorKV.set('since', String(args.since || Date.now()));
    } else {
      CapacitorKV.remove('refresh');
      CapacitorKV.remove('uid');
    }
    resolve();
  } catch (e) {
    reject(e);
  }
});

// The app was opened: everything up to now has been seen.
addEventListener('vexoSeen', function (resolve, reject, args) {
  try {
    CapacitorKV.set('since', String((args && args.at) || Date.now()));
    CapacitorKV.set('count', '0');
    try { CapacitorNotifications.clearBadge(); } catch (e) {}
    resolve();
  } catch (e) {
    reject(e);
  }
});

// Android with push on: pushes already show new messages, so skip the checks.
addEventListener('vexoPush', function (resolve, reject, args) {
  try {
    if (args && args.on) CapacitorKV.set('push', '1');
    else CapacitorKV.remove('push');
    resolve();
  } catch (e) {
    reject(e);
  }
});

addEventListener('checkVexo', async function (resolve, reject) {
  try {
    if (kv('push') === '1') return resolve();
    var refresh = kv('refresh');
    var uid = kv('uid');
    if (!refresh || !uid) return resolve();
    var since = Number(kv('since')) || Date.now();
    var startedAt = Date.now();

    var tokRes = await fetch('https://securetoken.googleapis.com/v1/token?key=' + API_KEY, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(refresh),
    });
    var tok = await tokRes.json();
    if (!tok || !tok.id_token) return resolve();
    if (tok.refresh_token) CapacitorKV.set('refresh', tok.refresh_token);
    var headers = { Authorization: 'Bearer ' + tok.id_token, 'Content-Type': 'application/json' };

    var names = {};
    async function nameOf(id) {
      if (names[id]) return names[id];
      try {
        var u = await (await fetch(DOCS + '/users/' + id, { method: 'GET', headers: headers })).json();
        names[id] = str(u.fields, 'displayName') || str(u.fields, 'username') || 'Vexo';
      } catch (e) {
        names[id] = 'Vexo';
      }
      return names[id];
    }

    var notes = [];

    // Mentions and replies to me.
    var mentions = await (
      await fetch(DOCS + '/users/' + uid + ':runQuery', {
        method: 'POST',
        headers: headers,
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'inbox' }],
            where: { fieldFilter: { field: { fieldPath: 'at' }, op: 'GREATER_THAN', value: { timestampValue: new Date(since).toISOString() } } },
            orderBy: [{ field: { fieldPath: 'at' }, direction: 'DESCENDING' }],
            limit: 8,
          },
        }),
      })
    ).json();
    for (var i = 0; i < (mentions || []).length; i++) {
      var d = mentions[i].document;
      if (!d) continue;
      notes.push({ title: await nameOf(str(d.fields, 'authorId')), body: str(d.fields, 'snippet') || '@', thread: 'mentions' });
    }

    // Direct messages with something new from someone else.
    var dms = await (
      await fetch(DOCS + ':runQuery', {
        method: 'POST',
        headers: headers,
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'dms' }],
            where: { fieldFilter: { field: { fieldPath: 'members' }, op: 'ARRAY_CONTAINS', value: { stringValue: uid } } },
            limit: 100,
          },
        }),
      })
    ).json();
    for (var j = 0; j < (dms || []).length; j++) {
      var dm = dms[j].document;
      if (!dm) continue;
      var by = str(dm.fields, 'lastMessageBy');
      if (!by || by === uid || time(dm.fields, 'lastMessageAt') <= since) continue;
      var group = str(dm.fields, 'type') === 'group';
      var who = await nameOf(by);
      notes.push({
        title: group ? (str(dm.fields, 'name') || who) : who,
        body: (group ? who + ': ' : '') + (str(dm.fields, 'lastSnippet') || '…'),
        thread: dm.name.split('/').pop(),
      });
    }

    if (notes.length) {
      var base = Math.floor(Date.now() % 1000000000);
      CapacitorNotifications.schedule(
        notes.slice(0, 8).map(function (n, k) {
          return { id: base + k, title: n.title, body: n.body, threadIdentifier: n.thread, group: n.thread, smallIcon: 'ic_stat_vexo', sound: 'default.caf', scheduleAt: new Date(Date.now() + 500) };
        }),
      );
      var count = (Number(kv('count')) || 0) + notes.length;
      CapacitorKV.set('count', String(count));
      try { CapacitorNotifications.setBadge({ count: count }); } catch (e) {}
    }
    CapacitorKV.set('since', String(startedAt));
    resolve();
  } catch (e) {
    reject(e);
  }
});
