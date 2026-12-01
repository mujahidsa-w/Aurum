import { doc, getDoc } from 'firebase/firestore';
import { useEffect, useRef } from 'react';
import { deleteReminder } from '../data/api';
import { useDms, useInbox, useMutedSpaces, useReminders } from '../data/hooks';
import { toast } from '../components/ui';
import { myUid, session } from '../data/session';
import { db } from '../firebase';
import { activeFocus } from '../lib/focus';
import { t } from '../lib/i18n';
import { isAppActive, isNative, nativeNotify } from '../lib/native';
import { prefs } from '../lib/prefs';
import { pushCovers } from '../lib/push';
import { location$, navigate } from '../lib/router';

let ctx: AudioContext | null = null;
export function ping() {
  try {
    ctx ??= new AudioContext();
    const now = ctx.currentTime;
    for (const [i, f] of [880, 1320].entries()) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, now + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.12, now + i * 0.09 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.09 + 0.18);
      o.connect(g).connect(ctx.destination);
      o.start(now + i * 0.09);
      o.stop(now + i * 0.09 + 0.2);
    }
  } catch {
    /* audio unavailable */
  }
}

const names = new Map<string, Promise<string>>();
function nameOf(uid: string) {
  let p = names.get(uid);
  if (!p) {
    p = getDoc(doc(db, 'users', uid))
      .then((s) => (s.data()?.displayName as string) || (s.data()?.username as string) || 'Vexo')
      .catch(() => 'Vexo');
    names.set(uid, p);
  }
  return p;
}

function viewing(url: string) {
  const visible = isNative ? isAppActive() : document.visibilityState === 'visible';
  return visible && location$.get().startsWith(url);
}

function notify(title: string, body: string, url: string) {
  const p = prefs.get();
  const me = session.get().profile;
  if (me?.status === 'dnd') return;
  // In the background with push on, the push itself is the notification.
  if (pushCovers()) return;
  if (isNative) {
    // A real iPhone notification: banner, sound, and a tap opens the conversation.
    nativeNotify(title, body, url);
    return;
  }
  if (p.notifySound) ping();
  if (p.notifyDesktop && typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
    try {
      const n = new Notification(title, { body, icon: '/icon-192.png', tag: url });
      n.onclick = () => {
        window.focus();
        navigate(url);
        n.close();
      };
    } catch {
      /* Home Screen apps only show notifications through the service worker */
    }
  }
}

/** Notifications for new mentions and direct messages. */
/** A focus mode that is on right now silences spaces, and DMs unless it lets them through. */
function focusBlocks(kind: 'space' | 'dm') {
  const me = session.get().profile;
  const f = me ? activeFocus(me.focus, me.tz) : null;
  return !!f && (kind === 'space' || !f.dms);
}

export function Notifier() {
  const inbox = useInbox();
  const dms = useDms();
  const reminders = useReminders();
  const muted = useMutedSpaces();
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  // Reminders: in the apps the phone delivers them at the set time; on the web they fire here.
  useEffect(() => {
    if (!reminders?.length) return;
    const check = () => {
      const now = Date.now();
      for (const r of reminders) {
        if (r.due > now) continue;
        if (!isNative && now - r.due < 6 * 3600000) {
          toast(`${t('msg.reminderTitle')}: ${r.snippet}`, 'info');
          notify(t('msg.reminderTitle'), r.snippet, r.url);
        }
        deleteReminder(r.id).catch(() => {});
      }
    };
    check();
    const id = setInterval(check, 15000);
    return () => clearInterval(id);
  }, [reminders]);
  const seenInbox = useRef<Set<string> | null>(null);
  const seenDm = useRef<Map<string, number> | null>(null);

  useEffect(() => {
    if (!inbox) return;
    if (!seenInbox.current) {
      seenInbox.current = new Set(inbox.map((i) => i.id));
      return;
    }
    for (const i of inbox) {
      if (seenInbox.current.has(i.id)) continue;
      seenInbox.current.add(i.id);
      const url = `/channels/${i.serverId}/${i.channelId}${i.threadId ? `/t/${i.threadId}` : ''}`;
      if (viewing(url) || (i.serverId && mutedRef.current.has(i.serverId)) || focusBlocks('space')) continue;
      nameOf(i.authorId).then((who) => notify(who, i.snippet || t('nav.inbox'), url));
    }
  }, [inbox]);

  useEffect(() => {
    if (!dms) return;
    const me = myUid();
    if (!seenDm.current) {
      seenDm.current = new Map(dms.map((d) => [d.id, d.lastMessageAt]));
      return;
    }
    for (const d of dms) {
      const prev = seenDm.current.get(d.id) ?? 0;
      seenDm.current.set(d.id, d.lastMessageAt);
      if (d.lastMessageAt > prev + 50 && d.lastMessageBy && d.lastMessageBy !== me && prev !== 0) {
        const url = `/channels/@me/${d.id}`;
        if (viewing(url) || focusBlocks('dm')) continue;
        const text = d.lastSnippet || t('nav.newDm');
        nameOf(d.lastMessageBy).then((who) => notify(d.type === 'group' ? d.name || who : who, d.type === 'group' ? `${who}: ${text}` : text, url));
      }
    }
  }, [dms]);

  return null;
}
