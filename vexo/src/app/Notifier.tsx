import { useEffect, useRef } from 'react';
import { useDms, useInbox } from '../data/hooks';
import { myUid, session } from '../data/session';
import { t } from '../lib/i18n';
import { prefs } from '../lib/prefs';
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

function notify(title: string, body: string, url: string) {
  const p = prefs.get();
  const me = session.get().profile;
  if (me?.status === 'dnd') return;
  if (p.notifySound) ping();
  if (p.notifyDesktop && typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
    const n = new Notification(title, { body, icon: '/favicon.svg', tag: url });
    n.onclick = () => {
      window.focus();
      navigate(url);
      n.close();
    };
  }
}

/** Plays a sound and shows desktop notifications for new mentions and DMs. */
export function Notifier() {
  const inbox = useInbox();
  const dms = useDms();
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
      const url = `/channels/${i.serverId}/${i.channelId}`;
      const viewing = location$.get().startsWith(url) && document.visibilityState === 'visible';
      if (!viewing) notify(t('nav.inbox'), i.snippet, url);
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
        const viewing = location$.get().startsWith(url) && document.visibilityState === 'visible';
        if (!viewing) notify(t('nav.dms'), t('nav.newDm'), url);
      }
    }
  }, [dms]);

  return null;
}
