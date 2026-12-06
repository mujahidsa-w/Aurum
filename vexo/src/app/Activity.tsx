// Activity: who liked, commented on, sent gifts to and followed you, where you were mentioned,
// and who you follow is live now. Likes and follows on the same day are grouped into one row
// ("Sara and 3 others liked your video"). Built from the records themselves, so nothing extra
// has to be written when someone likes or follows.
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { AtSign, Bell, ChevronLeft, Gift, UserPlus } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Avatar } from '../components/Avatar';
import { giftById } from '../data/gifts';
import { useInbox, useRelationships, useUser } from '../data/hooks';
import { myUid } from '../data/session';
import { db } from '../firebase';
import { useT } from '../lib/i18n';
import { navigate } from '../lib/router';
import { prefs } from '../lib/prefs';
import { createStore } from '../lib/store';

type Kind = 'gift' | 'follow' | 'mention' | 'request';
interface Item {
  key: string;
  kind: Kind;
  actors: string[];
  at: number;
  text?: string;
  go: () => void;
}

const SEEN_KEY = 'vibe.activitySeen';
const readSeen = () => {
  try {
    return Number(localStorage.getItem(SEEN_KEY)) || 0;
  } catch {
    return 0;
  }
};
const seen$ = createStore<number>(readSeen());
function markSeen() {
  const n = Date.now();
  seen$.set(n);
  try {
    localStorage.setItem(SEEN_KEY, String(n));
  } catch {
    /* private window */
  }
}
const giftLabel = (id: string) => {
  const g = giftById(id);
  return g ? `${g.emoji} ${prefs.get().locale === 'ar' ? g.ar : g.en}` : '';
};
const day = (ms: number) => Math.floor(ms / 86400000);
const at = (v: unknown) => (v as { toMillis?: () => number })?.toMillis?.() ?? 0;

function useGiftsToMe() {
  const [list, setList] = useState<{ id: string; from: string; item: string; at: number }[]>([]);
  useEffect(() => {
    const me = myUid();
    if (!me) return;
    return onSnapshot(
      query(collection(db, 'gifts'), where('to', '==', me), limit(50)),
      (qs) => setList(qs.docs.map((d) => ({ id: d.id, from: String(d.get('from')), item: String(d.get('item')), at: at(d.get('at')) }))),
      () => {},
    );
  }, []);
  return list;
}

function useFollowers() {
  const [list, setList] = useState<{ from: string; at: number }[]>([]);
  useEffect(() => {
    const me = myUid();
    if (!me) return;
    return onSnapshot(
      query(collection(db, 'follows'), where('to', '==', me)),
      (qs) => setList(qs.docs.map((d) => ({ from: String(d.get('from')), at: at(d.get('at')) }))),
      () => {},
    );
  }, []);
  return list;
}

export function useActivity(): Item[] {
  const followers = useFollowers();
  const gifts = useGiftsToMe();
  const rels = useRelationships();
  const inbox = useInbox() ?? [];
  return useMemo(() => {
    const out: Item[] = [];
    const groups = new Map<string, Item>();
    const group = (key: string, base: Omit<Item, 'actors' | 'key'>, actor: string) => {
      const g = groups.get(key);
      if (g) {
        if (!g.actors.includes(actor)) g.actors.push(actor);
        g.at = Math.max(g.at, base.at);
      } else {
        const it = { ...base, key, actors: [actor] };
        groups.set(key, it);
        out.push(it);
      }
    };
    for (const f of [...followers].sort((a, b) => b.at - a.at)) {
      group(`follow:${day(f.at)}`, { kind: 'follow', at: f.at, go: () => navigate(`/channels/@me/profile?u=${f.from}`) }, f.from);
    }
    // One follower opens their profile; several open yours.
    for (const g of groups.values()) if (g.kind === 'follow' && g.actors.length > 1) g.go = () => navigate('/channels/@me/profile');
    for (const g of gifts) out.push({ key: `g:${g.id}`, kind: 'gift', actors: [g.from], at: g.at, text: giftLabel(g.item), go: () => navigate(`/channels/@me/profile?u=${g.from}`) });
    for (const r of rels ?? []) if (r.type === 'incoming') out.push({ key: `r:${r.id}`, kind: 'request', actors: [r.id], at: r.since, go: () => navigate('/channels/@me/friends') });
    for (const i of inbox) {
      out.push({
        key: `m:${i.id}`,
        kind: 'mention',
        actors: [i.authorId],
        at: i.at,
        text: i.snippet,
        go: () => (i.serverId ? navigate(`/channels/${i.serverId}/${i.channelId}${i.threadId ? `/t/${i.threadId}` : ''}?m=${i.messageId}`) : navigate(`/channels/@me/${i.channelId}`)),
      });
    }
    return out.sort((a, b) => b.at - a.at);
  }, [followers, gifts, rels, inbox]);
}

/** How many things happened since you last opened Activity. */
export function useActivityUnread() {
  const items = useActivity();
  const seen = seen$.use();
  return items.filter((i) => i.at > seen).length;
}

const ICON: Record<Kind, ReactNode> = {
  gift: <Gift size={13} />,
  follow: <UserPlus size={13} />,
  mention: <AtSign size={13} />,
  request: <UserPlus size={13} />,
};

function ago(ms: number, t: ReturnType<typeof useT>) {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return t('act.now');
  if (s < 3600) return t('act.m', { n: Math.floor(s / 60) });
  if (s < 86400) return t('act.h', { n: Math.floor(s / 3600) });
  if (s < 604800) return t('act.d', { n: Math.floor(s / 86400) });
  return new Date(ms).toLocaleDateString();
}

function Row({ it, unread }: { it: Item; unread: boolean }) {
  const t = useT();
  const first = useUser(it.actors[0]);
  const second = useUser(it.actors[1] ?? null);
  const name = first?.displayName ?? '…';
  const more = it.actors.length - 1;
  const who = more <= 0 ? name : more === 1 ? t('act.two', { a: name, b: second?.displayName ?? '…' }) : t('act.many', { a: name, n: more });
  const what = {
    gift: t('act.gift', { gift: it.text ?? '' }),
    follow: t('act.followed'),
    mention: t('act.mentioned'),
    request: t('act.request'),
  }[it.kind];
  return (
    <li>
      <button type="button" className={unread ? 'act-row is-new' : 'act-row'} onClick={it.go}>
        <span className="act-pics">
          <Avatar user={first} size={46} fallbackId={it.actors[0]} />
          {more > 0 ? (
            <span className="act-pic2">
              <Avatar user={second} size={30} fallbackId={it.actors[1]} />
            </span>
          ) : null}
          <span className={`act-kind is-${it.kind}`}>{ICON[it.kind]}</span>
        </span>
        <span className="act-text">
          <span>
            <strong>{who}</strong> {what} <time>{ago(it.at, t)}</time>
          </span>
          {it.text && it.kind !== 'gift' ? (
            <span className="act-quote" dir="auto">
              {it.text}
            </span>
          ) : null}
        </span>
      </button>
    </li>
  );
}

const TABS = ['all', 'mention', 'follow', 'request', 'gift'] as const;

export function ActivityPage() {
  const t = useT();
  const items = useActivity();
  const [tab, setTab] = useState<(typeof TABS)[number]>('all');
  // What was new when the page opened stays marked until you leave.
  const [seenAtOpen] = useState(() => seen$.get());
  useEffect(() => {
    markSeen();
    return () => markSeen();
  }, []);
  const shown = items.filter((i) => tab === 'all' || i.kind === tab || false);
  const today = day(Date.now());
  const sections: [string, Item[]][] = [
    [t('act.today'), shown.filter((i) => day(i.at) === today)],
    [t('act.week'), shown.filter((i) => day(i.at) < today && day(i.at) >= today - 7)],
    [t('act.earlier'), shown.filter((i) => day(i.at) < today - 7)],
  ];
  return (
    <div className="phone-page act-page">
      <header className="page-head act-head">
        <button type="button" className="vp-round" aria-label={t('c.back')} onClick={() => history.back()}>
          <ChevronLeft size={22} className="flip-rtl" />
        </button>
        <h1>{t('act.title')}</h1>
        <span />
      </header>
      <div className="act-tabs" role="tablist">
        {TABS.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k)}>
            {t(`act.tab.${k}` as 'act.tab.all')}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <div className="act-empty">
          <span className="act-empty-ring">
            <Bell size={30} aria-hidden />
          </span>
          <strong>{t('act.empty')}</strong>
          <span>{t('act.emptySub')}</span>
        </div>
      ) : (
        sections.map(([title, list]) =>
          list.length ? (
            <section key={title} className="act-section">
              <h2>{title}</h2>
              <ul className="act-list">
                {list.map((it) => (
                  <Row key={it.key} it={it} unread={it.at > seenAtOpen} />
                ))}
              </ul>
            </section>
          ) : null,
        )
      )}
    </div>
  );
}
