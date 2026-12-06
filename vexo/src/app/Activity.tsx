// Activity: who liked, commented on, sent gifts to and followed you, where you were mentioned,
// and who you follow is live now. Likes and follows on the same day are grouped into one row
// ("Sara and 3 others liked your video"). Built from the records themselves, so nothing extra
// has to be written when someone likes or follows.
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { AtSign, Bell, ChevronLeft, Gift, Heart, MessageCircle, Radio, UserPlus } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Avatar } from '../components/Avatar';
import { giftById } from '../data/gifts';
import { useInbox, useUser } from '../data/hooks';
import { toMessage } from '../data/models';
import { myUid } from '../data/session';
import type { Message } from '../data/types';
import { db } from '../firebase';
import { useT } from '../lib/i18n';
import { navigate } from '../lib/router';
import { prefs } from '../lib/prefs';
import { createStore } from '../lib/store';
import { ReelThumb, toReel, useFollowing, type Reel } from './Reels';

type Kind = 'like' | 'comment' | 'gift' | 'follow' | 'mention' | 'live';
interface Item {
  key: string;
  kind: Kind;
  actors: string[];
  at: number;
  reel?: Reel;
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

function useMyReels() {
  const [list, setList] = useState<Reel[]>([]);
  useEffect(() => {
    const me = myUid();
    if (!me) return;
    return onSnapshot(
      query(collection(db, 'reels'), where('author', '==', me)),
      (qs) => setList(qs.docs.map(toReel).filter((r) => r.audience !== 'draft').sort((a, b) => b.createdAt - a.createdAt)),
      () => {},
    );
  }, []);
  return list;
}

function useLikesOn(ids: string[]) {
  const [list, setList] = useState<{ uid: string; reel: string; at: number }[]>([]);
  const k = ids.slice(0, 30).join(',');
  useEffect(() => {
    if (!k) return setList([]);
    return onSnapshot(
      query(collection(db, 'likes'), where('reel', 'in', k.split(','))),
      (qs) => setList(qs.docs.map((d) => ({ uid: String(d.get('uid')), reel: String(d.get('reel')), at: at(d.get('at')) }))),
      () => {},
    );
  }, [k]);
  return list;
}

function useCommentsOn(ids: string[]) {
  const [map, setMap] = useState<Record<string, Message[]>>({});
  const k = ids.slice(0, 12).join(',');
  useEffect(() => {
    if (!k) return;
    const offs = k.split(',').map((id) =>
      onSnapshot(
        query(collection(db, 'reels', id, 'messages'), orderBy('createdAt', 'desc'), limit(15)),
        (qs) => setMap((m) => ({ ...m, [id]: qs.docs.map((d) => toMessage(d.id, d.data())) })),
        () => {},
      ),
    );
    return () => offs.forEach((f) => f());
  }, [k]);
  return map;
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

function useLivesOf(people: Set<string>) {
  const [list, setList] = useState<{ id: string; host: string; at: number; title: string }[]>([]);
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'lives'), where('on', '==', true)),
        (qs) => setList(qs.docs.map((d) => ({ id: d.id, host: String(d.get('host')), at: at(d.get('startedAt')), title: String(d.get('title') ?? '') }))),
        () => {},
      ),
    [],
  );
  return list.filter((l) => people.has(l.host));
}

export function useActivity(): Item[] {
  const me = myUid();
  const reels = useMyReels();
  const ids = reels.map((r) => r.id);
  const likes = useLikesOn(ids);
  const comments = useCommentsOn(ids);
  const followers = useFollowers();
  const following = useFollowing();
  const lives = useLivesOf(following);
  const inbox = useInbox() ?? [];
  return useMemo(() => {
    const byId = new Map(reels.map((r) => [r.id, r]));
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
    for (const l of [...likes].sort((a, b) => b.at - a.at)) {
      if (l.uid === me || !byId.has(l.reel)) continue;
      const r = byId.get(l.reel)!;
      group(`like:${l.reel}:${day(l.at)}`, { kind: 'like', at: l.at, reel: r, go: () => navigate(`/channels/@me/reels?r=${r.id}`) }, l.uid);
    }
    for (const [rid, list] of Object.entries(comments)) {
      const r = byId.get(rid);
      if (!r) continue;
      for (const m of list) {
        if (m.authorId === me) continue;
        out.push({
          key: `c:${m.id}`,
          kind: m.gift ? 'gift' : 'comment',
          actors: [m.authorId],
          at: m.createdAt,
          reel: r,
          text: m.gift ? giftLabel(m.gift.id) : m.content,
          go: () => navigate(`/channels/@me/reels?r=${r.id}`),
        });
      }
    }
    for (const f of [...followers].sort((a, b) => b.at - a.at)) {
      group(`follow:${day(f.at)}`, { kind: 'follow', at: f.at, go: () => navigate(`/channels/@me/profile?u=${f.from}`) }, f.from);
    }
    // One follower opens their profile; several open yours.
    for (const g of groups.values()) if (g.kind === 'follow' && g.actors.length > 1) g.go = () => navigate('/channels/@me/profile');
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
    for (const l of lives) out.push({ key: `l:${l.id}`, kind: 'live', actors: [l.host], at: l.at, text: l.title, go: () => navigate('/channels/@me/lives') });
    return out.sort((a, b) => b.at - a.at);
  }, [me, reels, likes, comments, followers, inbox, lives]);
}

/** How many things happened since you last opened Activity. */
export function useActivityUnread() {
  const items = useActivity();
  const seen = seen$.use();
  return items.filter((i) => i.at > seen).length;
}

const ICON: Record<Kind, ReactNode> = {
  like: <Heart size={13} fill="currentColor" strokeWidth={0} />,
  comment: <MessageCircle size={13} fill="currentColor" strokeWidth={0} />,
  gift: <Gift size={13} />,
  follow: <UserPlus size={13} />,
  mention: <AtSign size={13} />,
  live: <Radio size={13} />,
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
    like: t(it.reel?.kind === 'photo' ? 'act.likedPhoto' : 'act.likedVideo'),
    comment: t('act.commented'),
    gift: t('act.gift', { gift: it.text ?? '' }),
    follow: t('act.followed'),
    mention: t('act.mentioned'),
    live: t('act.live'),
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
        {it.reel ? (
          <span className="act-thumb">
            <ReelThumb r={it.reel} />
          </span>
        ) : it.kind === 'live' ? (
          <span className="live-pill">LIVE</span>
        ) : null}
      </button>
    </li>
  );
}

const TABS = ['all', 'like', 'comment', 'follow', 'mention'] as const;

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
  const shown = items.filter((i) => tab === 'all' || i.kind === tab || (tab === 'comment' && i.kind === 'gift'));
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
