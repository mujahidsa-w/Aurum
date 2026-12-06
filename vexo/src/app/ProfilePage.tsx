// VIBE profile: cover, picture, name with the blue tick, bio, place and link; following,
// followers and likes; Follow and Message; and Videos · Liked · Saved.
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { BadgeCheck, Ban, ChevronLeft, ChevronRight, Eye, Flag, Link2, Lock, MoreHorizontal, MapPin, MessageCircle, Settings } from 'lucide-react';
import { useEffect, useState, type CSSProperties } from 'react';
import { Avatar, hueFor, ServerIcon } from '../components/Avatar';
import { BannerArt, legendOf } from '../components/Cosmetics';
import { LegendScene } from '../components/Legend';
import { Button, closeSheet, openSheet, SheetGroup, SheetItem, toastError } from '../components/ui';
import { blockPerson, openReport, VerifyButton } from '../components/Report';
import { openDm } from '../data/api';
import { useMyServerIds, useServer, useUser } from '../data/hooks';
import { myUid } from '../data/session';
import { db } from '../firebase';
import { useT } from '../lib/i18n';
import { navigate } from '../lib/router';
import { openOverlay } from './state';
import { fmtN, ReelThumb, setFollow, toReel, useFollowing, type Reel } from './Reels';

function useCount(field: 'from' | 'to', uid: string) {
  const [n, setN] = useState(0);
  useEffect(() => onSnapshot(query(collection(db, 'follows'), where(field, '==', uid)), (qs) => setN(qs.size), () => {}), [field, uid]);
  return n;
}

function useAuthorReels(uid: string) {
  const [list, setList] = useState<Reel[]>([]);
  useEffect(
    () =>
      onSnapshot(
        uid === myUid() ? query(collection(db, 'reels'), where('author', '==', uid)) : query(collection(db, 'reels'), where('author', '==', uid), where('audience', '==', 'all')),
        (qs) => setList(qs.docs.map(toReel).filter((r) => r.audience !== 'draft').sort((a, b) => b.createdAt - a.createdAt)),
        () => {},
      ),
    [uid],
  );
  return list;
}

/** Reels pointed at by likes/ or saves/ records of one person. */
function usePointed(coll: 'likes' | 'saves', uid: string, on: boolean) {
  const [list, setList] = useState<Reel[] | null>(null);
  useEffect(() => {
    if (!on) return;
    return onSnapshot(
      query(collection(db, coll), where('uid', '==', uid)),
      async (qs) => {
        const ids = qs.docs.map((d) => ({ id: String(d.get('reel')), at: d.get('at')?.toMillis?.() ?? 0 })).sort((a, b) => b.at - a.at).slice(0, 60);
        const docs = await Promise.all(ids.map((x) => getDoc(doc(db, 'reels', x.id)).catch(() => null)));
        setList(docs.filter((d) => d?.exists()).map((d) => toReel(d!)));
      },
      () => setList([]),
    );
  }, [coll, uid, on]);
  return list;
}

function Grid({ list, empty }: { list: Reel[] | null; empty: string }) {
  if (!list) return null;
  if (!list.length) return <p className="vp-empty">{empty}</p>;
  return (
    <ul className="vp-grid">
      {list.map((r) => (
        <li key={r.id}>
          <button type="button" className="vp-tile" onClick={() => navigate(`/channels/@me/reels?r=${r.id}`)}>
            <ReelThumb r={r} />
            <span>
              {r.audience === 'me' ? <Lock size={12} aria-label="private" /> : <Eye size={12} aria-hidden />} {fmtN(r.views)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function ProfilePage() {
  const t = useT();
  const me = myUid();
  const uid = new URLSearchParams(location.search).get('u') || me;
  const mine = uid === me;
  const user = useUser(uid);
  const following = useFollowing();
  const followingN = useCount('from', uid);
  const followersN = useCount('to', uid);
  const reels = useAuthorReels(uid);
  const [tab, setTab] = useState<'spaces' | 'videos' | 'liked' | 'saved'>('videos');
  const liked = usePointed('likes', uid, tab === 'liked');
  const saved = usePointed('saves', uid, tab === 'saved' && mine);
  const totalLikes = reels.reduce((s, r) => s + r.likes, 0);
  if (user === undefined) return <div className="phone-page vp is-loading" />;
  if (user === null) return <div className="phone-page vp"><p className="vp-empty">{t('vp.gone')}</p></div>;
  const on = following.has(uid);
  const legend = legendOf(user);
  const site = user.website ? (user.website.startsWith('http') ? user.website : `https://${user.website}`) : '';
  return (
    <div className="phone-page vp">
      <div className="vp-cover" style={{ '--banner': user.bannerColor, '--hue': hueFor(user.id) } as CSSProperties}>
        {legend ? <LegendScene fx={legend} /> : <BannerArt user={user} image={user.banner} />}
        <div className="vp-cover-bar">
          {!mine ? (
            <button type="button" className="vp-round" aria-label={t('c.back')} onClick={() => history.back()}>
              <ChevronLeft size={22} className="flip-rtl" />
            </button>
          ) : (
            <span />
          )}
          {mine ? (
            <button type="button" className="vp-round" aria-label={t('nav.settings')} onClick={() => navigate('/channels/@me/settings')}>
              <Settings size={20} />
            </button>
          ) : null}
        </div>
      </div>
      <div className="vp-body">
        <div className="vp-pic">
          <Avatar user={user} size={96} />
        </div>
        <h1 className="vp-name">
          {user.displayName}
          {user.verified ? <BadgeCheck size={22} className="verified" aria-label={t('vp.verified')} /> : null}
        </h1>
        <p className="vp-handle">@{user.username}</p>
        {user.about ? (
          <p className="vp-bio" dir="auto">
            {user.about}
          </p>
        ) : null}
        {user.location || site ? (
          <p className="vp-meta">
            {user.location ? (
              <span dir="auto">
                <MapPin size={14} aria-hidden /> {user.location}
              </span>
            ) : null}
            {site ? (
              <a href={site} target="_blank" rel="noreferrer noopener">
                <Link2 size={14} aria-hidden /> {user.website.replace(/^https?:\/\//, '')}
              </a>
            ) : null}
          </p>
        ) : null}
        <div className="vp-stats">
          <span>
            <strong>{fmtN(followingN)}</strong> {t('vp.following')}
          </span>
          <span>
            <strong>{fmtN(followersN)}</strong> {t('vp.followers')}
          </span>
          <span>
            <strong>{fmtN(totalLikes)}</strong> {t('vp.likes')}
          </span>
        </div>
        <div className="vp-actions">
          {mine ? (
            <Button className="vp-main" onClick={() => openOverlay({ kind: 'userSettings', tab: 'profile' })}>
              {t('pf.editProfile')}
            </Button>
          ) : (
            <Button className="vp-main" variant={on ? 'secondary' : 'primary'} onClick={() => void setFollow(uid, !on).catch(toastError)}>
              {on ? t('reel.followingOne') : t('reel.follow')}
            </Button>
          )}
          <VerifyButton uid={uid} on={!!user.verified} />
          {!mine ? (
            <button
              type="button"
              className="vp-square"
              aria-label={t('rp.more')}
              onClick={() =>
                openSheet(
                  <SheetGroup>
                    <SheetItem
                      icon={<Flag size={18} />}
                      label={t('rp.reportUser')}
                      onSelect={() => {
                        closeSheet();
                        openReport({ kind: 'user', target: uid, owner: uid });
                      }}
                    />
                    <SheetItem
                      icon={<Ban size={18} />}
                      danger
                      label={t('rp.blockName', { name: user.displayName })}
                      onSelect={() => {
                        closeSheet();
                        void blockPerson(uid, t);
                      }}
                    />
                  </SheetGroup>,
                )
              }
            >
              <MoreHorizontal size={20} />
            </button>
          ) : null}
          {!mine ? (
            <button
              type="button"
              className="vp-square"
              aria-label={t('vp.message')}
              onClick={async () => {
                try {
                  navigate(`/channels/@me/${await openDm(uid)}`);
                } catch (e) {
                  toastError(e);
                }
              }}
            >
              <MessageCircle size={20} />
            </button>
          ) : null}
        </div>
        <div className="vp-tabs" role="tablist">
          {(['videos', 'spaces', 'liked', ...(mine ? ['saved'] : [])] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k as typeof tab)}>
              {t(`vp.${k}` as 'vp.videos')}
            </button>
          ))}
        </div>
        {tab === 'spaces' ? <SpacesList uid={uid} mine={mine} /> : tab === 'videos' ? <Grid list={reels} empty={mine ? t('vp.noneMine') : t('vp.none')} /> : tab === 'liked' ? <Grid list={liked} empty={t('vp.noLikes')} /> : <Grid list={saved} empty={t('vp.noSaved')} />}
      </div>
    </div>
  );
}

/** Your spaces; on someone else's profile, the spaces you are both in. */
function SpacesList({ uid, mine }: { uid: string; mine: boolean }) {
  const t = useT();
  const ids = useMyServerIds();
  const [shared, setShared] = useState<string[] | null>(null);
  useEffect(() => {
    if (mine || !ids) return;
    let live = true;
    void Promise.all(ids.map((sid) => getDoc(doc(db, 'servers', sid, 'members', uid)).then((d) => (d.exists() ? sid : null)).catch(() => null))).then(
      (r) => live && setShared(r.filter((x): x is string => !!x)),
    );
    return () => {
      live = false;
    };
  }, [ids, uid, mine]);
  const list = mine ? ids : shared;
  if (!list) return <div className="vp-spaces is-loading" />;
  if (!list.length) return <p className="vp-empty">{mine ? t('vp.noSpacesMine') : t('vp.noSpacesShared')}</p>;
  return (
    <ul className="vp-spaces">
      {!mine ? <li className="vp-spaces-note">{t('vp.spacesShared')}</li> : null}
      {list.map((sid) => (
        <SpaceRow key={sid} sid={sid} />
      ))}
    </ul>
  );
}
function SpaceRow({ sid }: { sid: string }) {
  const t = useT();
  const s = useServer(sid);
  if (!s) return null;
  return (
    <li>
      <button type="button" className="vp-space" onClick={() => navigate(`/channels/${sid}`)}>
        <ServerIcon name={s.name} icon={s.icon} id={s.id} size={46} />
        <span className="vp-space-text">
          <strong>{s.name}</strong>
          <small>{s.memberCount === 1 ? t('rail.member1') : t('rail.members', { n: fmtN(s.memberCount) })}</small>
        </span>
        <ChevronRight size={18} className="flip-rtl" aria-hidden />
      </button>
    </li>
  );
}
