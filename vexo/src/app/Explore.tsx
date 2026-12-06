// Discover: search people, trending hashtags, popular creators, lives now, communities,
// and an explore grid of reels ranked like "For you".
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { Compass, Eye, Flame, Hash, Layers, Radio, Search } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Avatar } from '../components/Avatar';
import { useUser } from '../data/hooks';
import { toUser } from '../data/models';
import type { UserProfile } from '../data/types';
import { db } from '../firebase';
import { useT } from '../lib/i18n';
import { navigate } from '../lib/router';
import { Discover } from './Discover';
import { fmtN, reelScore, ReelThumb, reelUrl, useAllReels, useBlocked, type Reel } from './Reels';

function usePeopleSearch(q: string) {
  const [list, setList] = useState<UserProfile[]>([]);
  useEffect(() => {
    const s = q.trim().toLowerCase().replace(/^@/, '');
    if (s.length < 2) return setList([]);
    return onSnapshot(
      query(collection(db, 'users'), where('username', '>=', s), where('username', '<=', s + ''), limit(12)),
      (qs) => setList(qs.docs.map((d) => toUser(d.id, d.data()))),
      () => setList([]),
    );
  }, [q]);
  return list;
}

function useLiveCount() {
  const [n, setN] = useState(0);
  useEffect(() => onSnapshot(query(collection(db, 'lives'), where('on', '==', true)), (qs) => setN(qs.size), () => {}), []);
  return n;
}

function Creator({ uid, likes }: { uid: string; likes: number }) {
  const u = useUser(uid);
  return (
    <button type="button" className="ex-creator" onClick={() => navigate(`/channels/@me/profile?u=${uid}`)}>
      <Avatar user={u} size={58} />
      <strong>{u?.displayName ?? '…'}</strong>
      <span>♥ {fmtN(likes)}</span>
    </button>
  );
}

function Tile({ r }: { r: Reel }) {
  return (
    <li>
      <button type="button" className="ex-tile" onClick={() => navigate(`/channels/@me/reels?r=${r.id}`)}>
        <ReelThumb r={r} />
        <span>
          <Eye size={11} aria-hidden /> {fmtN(r.views)}
        </span>
      </button>
    </li>
  );
}

export function ExplorePage() {
  const t = useT();
  const [seg, setSeg] = useState<'spaces' | 'videos'>(() => {
    try {
      return localStorage.getItem('vibe.exploreSeg') === 'videos' ? 'videos' : 'spaces';
    } catch {
      return 'spaces';
    }
  });
  const pick = (v: 'spaces' | 'videos') => {
    setSeg(v);
    try {
      localStorage.setItem('vibe.exploreSeg', v);
    } catch {
      /* ignore */
    }
  };
  const segs = (
    <div className="ex-seg" role="tablist">
      {(['spaces', 'videos'] as const).map((v) => (
        <button key={v} type="button" role="tab" aria-selected={seg === v} className={seg === v ? 'is-on' : ''} onClick={() => pick(v)}>
          {t(v === 'spaces' ? 'tab.spaces' : 'tab.videos')}
        </button>
      ))}
    </div>
  );
  if (seg === 'spaces')
    return (
      <div className="phone-page explore-page">
        <div className="page-head">
          <h1>
            <Compass size={24} aria-hidden /> {t('ex.title')}
          </h1>
        </div>
        {segs}
        <Discover embedded />
      </div>
    );
  return <ExploreVideos segs={segs} />;
}

function ExploreVideos({ segs }: { segs: ReactNode }) {
  const t = useT();
  const [q, setQ] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const all = useAllReels();
  const blocked = useBlocked();
  const reels = useMemo(() => all?.filter((r) => !blocked.has(r.author)) ?? null, [all, blocked]);
  const people = usePeopleSearch(q);
  const lives = useLiveCount();
  const ranked = useMemo(() => (reels ? [...reels].sort((a, b) => reelScore(b) - reelScore(a)) : []), [reels]);
  const tags = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of ranked) for (const h of r.caption.match(/#[\p{L}\p{N}_]{2,30}/gu) ?? []) m.set(h.toLowerCase(), (m.get(h.toLowerCase()) ?? 0) + 1 + r.likes * 0.1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  }, [ranked]);
  const creators = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of ranked) m.set(r.author, (m.get(r.author) ?? 0) + r.likes);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  }, [ranked]);
  const shown = ranked.filter((r) => {
    const s = q.trim().toLowerCase();
    if (tag && !r.caption.toLowerCase().includes(tag)) return false;
    return !s || s.startsWith('@') || r.caption.toLowerCase().includes(s);
  });
  return (
    <div className="phone-page explore-page">
      <div className="page-head">
        <h1>
          <Compass size={24} aria-hidden /> {t('ex.title')}
        </h1>
      </div>
      {segs}
      {tags[0] || ranked[0] ? (
        <div className="ex-hero">
          {ranked[0] ? (
            ranked[0].kind === 'photo' ? (
              <img className="ex-hero-video" src={reelUrl(ranked[0].key)} alt="" />
            ) : (
              <video className="ex-hero-video" src={`${reelUrl(ranked[0].key)}#t=${ranked[0].cover}`} preload="metadata" muted playsInline />
            )
          ) : null}
          <div className="ex-hero-text">
            <span className="ex-hero-kicker">
              <Flame size={14} aria-hidden /> {t('ex.trendingKicker')}
            </span>
            <strong dir="auto">{tags[0]?.[0] ?? ranked[0]?.caption.slice(0, 40)}</strong>
            <span>{t('ex.views', { n: fmtN(ranked.filter((r) => !tags[0] || r.caption.toLowerCase().includes(tags[0][0])).reduce((x, r) => x + r.views, 0)) })}</span>
          </div>
          <button type="button" className="ex-hero-go" onClick={() => (tags[0] ? setTag(tags[0][0]) : navigate(`/channels/@me/reels?r=${ranked[0].id}`))}>
            {t('ex.explore')}
          </button>
        </div>
      ) : null}
      <label className="ex-search">
        <Search size={18} aria-hidden />
        <input placeholder={t('ex.search')} value={q} onChange={(e) => setQ(e.target.value)} dir="auto" />
      </label>
      {people.length ? (
        <ul className="ex-people">
          {people.map((u) => (
            <li key={u.id}>
              <button type="button" className="ex-person" onClick={() => navigate(`/channels/@me/profile?u=${u.id}`)}>
                <Avatar user={u} size={40} />
                <span>
                  <strong>{u.displayName}</strong>
                  <span>@{u.username}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="ex-quick">
        <button type="button" className="ex-chip is-live" onClick={() => navigate('/channels/@me/lives')}>
          <Radio size={16} aria-hidden /> {t('live.title')} {lives ? <b>{lives}</b> : null}
        </button>
        <button type="button" className="ex-chip" onClick={() => navigate('/channels/@me/spaces')}>
          <Layers size={16} aria-hidden /> {t('ex.communities')}
        </button>
        <button type="button" className="ex-chip" onClick={() => navigate('/discover')}>
          <Compass size={16} aria-hidden /> {t('ex.findCommunities')}
        </button>
      </div>
      {tags.length ? (
        <section className="ex-section">
          <h2>
            <Hash size={18} aria-hidden /> {t('ex.tags')}
          </h2>
          <div className="ex-tags">
            {tags.map(([h]) => (
              <button key={h} type="button" className={tag === h ? 'ex-tag is-on' : 'ex-tag'} onClick={() => setTag(tag === h ? null : h)} dir="auto">
                {h}
              </button>
            ))}
          </div>
        </section>
      ) : null}
      {creators.length ? (
        <section className="ex-section">
          <h2>
            <Flame size={18} aria-hidden /> {t('ex.creators')}
          </h2>
          <div className="ex-creators">
            {creators.map(([uid, likes]) => (
              <Creator key={uid} uid={uid} likes={likes} />
            ))}
          </div>
        </section>
      ) : null}
      <section className="ex-section">
        <h2>{t('ex.trending')}</h2>
        {shown.length ? (
          <ul className="ex-grid">
            {shown.slice(0, 60).map((r) => (
              <Tile key={r.id} r={r} />
            ))}
          </ul>
        ) : (
          <p className="page-empty">{t('ex.nothing')}</p>
        )}
      </section>
    </div>
  );
}
