// VIBE profile: cover, picture, name with the blue tick, bio, place and link; following,
// followers; Follow and Message; and Spaces · Followers · Following · About.
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { BadgeCheck, Crown, Ban, ChevronLeft, ChevronRight, Flag, Link2, MoreHorizontal, MapPin, MessageCircle, Settings } from 'lucide-react';
import { useEffect, useState, type CSSProperties } from 'react';
import { Avatar, hueFor, ServerIcon } from '../components/Avatar';
import { BannerArt } from '../components/Cosmetics';
import { Button, closeSheet, openSheet, SheetGroup, SheetItem, toastError } from '../components/ui';
import { blockPerson, openReport, VerifyButton } from '../components/Report';
import { openDm } from '../data/api';
import { useMyServerIds, useServer, useUser } from '../data/hooks';
import { myUid } from '../data/session';
import { db } from '../firebase';
import { useT } from '../lib/i18n';
import { location$, navigate } from '../lib/router';
import { openOverlay } from './state';
import { setFollow, useFollowing } from '../data/follows';
import type { UserProfile } from '../data/types';

const fmtN = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}K` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(Math.max(0, n)));

function useCount(field: 'from' | 'to', uid: string) {
  const [n, setN] = useState(0);
  useEffect(() => onSnapshot(query(collection(db, 'follows'), where(field, '==', uid)), (qs) => setN(qs.size), () => {}), [field, uid]);
  return n;
}

/** People who follow uid (to) or whom uid follows (from). */
function useFollowList(uid: string, side: 'from' | 'to', on: boolean) {
  const [list, setList] = useState<string[] | null>(null);
  useEffect(() => {
    if (!on) return;
    return onSnapshot(
      query(collection(db, 'follows'), where(side, '==', uid)),
      (qs) => setList(qs.docs.map((d) => String(d.get(side === 'to' ? 'from' : 'to')))),
      () => setList([]),
    );
  }, [uid, side, on]);
  return list;
}

function PersonRow({ uid }: { uid: string }) {
  const u = useUser(uid);
  if (!u) return null;
  return (
    <li>
      <button type="button" className="vp-space" onClick={() => navigate(`/channels/@me/profile?u=${uid}`)}>
        <Avatar user={u} size={46} />
        <span className="vp-space-text">
          <strong>{u.displayName}</strong>
          <small>@{u.username}</small>
        </span>
        <ChevronRight size={18} className="flip-rtl" aria-hidden />
      </button>
    </li>
  );
}

function People({ list, empty }: { list: string[] | null; empty: string }) {
  if (!list) return <div className="vp-spaces is-loading" />;
  if (!list.length) return <p className="vp-empty">{empty}</p>;
  return (
    <ul className="vp-spaces">
      {list.map((id) => (
        <PersonRow key={id} uid={id} />
      ))}
    </ul>
  );
}

function About({ user }: { user: UserProfile }) {
  const t = useT();
  return (
    <div className="vp-about">
      <section>
        <h3>{t('pf.about')}</h3>
        <p dir="auto">{user.about || t('vp.noBio')}</p>
      </section>
      <section>
        <h3>{t('pf.memberSince')}</h3>
        <p>{new Date(user.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}</p>
      </section>
    </div>
  );
}

export function ProfilePage() {
  const loc = location$.use();
  const uid = new URLSearchParams(loc.split('?')[1] ?? '').get('u') || myUid();
  // A fresh page for each person (tabs and lists start over).
  return <ProfileView key={uid} uid={uid} />;
}

function ProfileView({ uid }: { uid: string }) {
  const t = useT();
  const me = myUid();
  const mine = uid === me;
  const user = useUser(uid);
  const following = useFollowing();
  const followingN = useCount('from', uid);
  const followersN = useCount('to', uid);
  const [tab, setTab] = useState<'spaces' | 'followers' | 'following' | 'about'>('spaces');
  const followers = useFollowList(uid, 'to', tab === 'followers');
  const followingList = useFollowList(uid, 'from', tab === 'following');
  if (user === undefined) return <div className="phone-page vp is-loading" />;
  if (user === null) return <div className="phone-page vp"><p className="vp-empty">{t('vp.gone')}</p></div>;
  const on = following.has(uid);
  const site = user.website ? (user.website.startsWith('http') ? user.website : `https://${user.website}`) : '';
  return (
    <div className="phone-page vp">
      <div className="vp-cover" style={{ '--banner': user.bannerColor, '--hue': hueFor(user.id) } as CSSProperties}>
        <BannerArt user={user} image={user.banner} />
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
          {user.premium ? (
            <button type="button" className="premium-mark" aria-label={t('pr.title')} onClick={() => navigate('/channels/@me/premium')}>
              <Crown size={20} />
            </button>
          ) : null}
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
          <button type="button" onClick={() => setTab('followers')}>
            <strong>{fmtN(followersN)}</strong> {t('vp.followers')}
          </button>
          <button type="button" onClick={() => setTab('following')}>
            <strong>{fmtN(followingN)}</strong> {t('vp.following')}
          </button>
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
          {(['spaces', 'followers', 'following', 'about'] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k)}>
              {t(`vp.${k}` as 'vp.spaces')}
            </button>
          ))}
        </div>
        {tab === 'spaces' ? (
          <SpacesList uid={uid} mine={mine} />
        ) : tab === 'followers' ? (
          <People list={followers} empty={t('vp.noFollowers')} />
        ) : tab === 'following' ? (
          <People list={followingList} empty={t('vp.noFollowing')} />
        ) : (
          <About user={user} />
        )}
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
