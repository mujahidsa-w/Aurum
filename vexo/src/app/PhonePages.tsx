// The pages behind the phone tab bar: your spaces, your messages, and you.
import { MomentsStrip } from './Moments';
import { useActivityUnread } from './Activity';
import { Bookmark, ChevronRight, Compass, Gamepad2, Moon, PenLine, Plus, Search, Settings, ShoppingBag, Sparkles, Flame, Target, Users, AtSign, Radio, Bell } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { LegendScene } from '../components/Legend';
import { RankList } from '../components/Ranks';
import { Avatar, hueFor, ServerIcon } from '../components/Avatar';
import { BadgeIcon, BannerArt, legendOf, nameColorOf, nameFxOf } from '../components/Cosmetics';
import { toastError } from '../components/ui';
import { saveFocus } from '../data/api';
import { itemById, levelOf, today, useWallet } from '../data/economy';
import { channelKey, isDmUnread, isUnread, useVisibleChannels, useDms, useInbox, useMoments, useMutedSpaces, useMyServerIds, useReadStates, useRelationships, useServer } from '../data/hooks';
import { myUid, now$, useMe } from '../data/session';
import { activeFocus, clockLabel } from '../lib/focus';
import { useT } from '../lib/i18n';
import { prefs } from '../lib/prefs';
import { navigate } from '../lib/router';
import { DmLine } from './CatchUp';
import { MOMENT_BGS, openMoments, openNewMoment } from './Moments';
import { openOverlay } from './state';

function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="page-head">
      <h1>{title}</h1>
      <div className="page-head-tools">{children}</div>
    </header>
  );
}
export function SquareButton({ label, onClick, children, dot }: { label: string; onClick: () => void; children: ReactNode; dot?: boolean }) {
  return (
    <button type="button" className="sq-btn" aria-label={label} title={label} onClick={onClick}>
      {children}
      {dot ? <span className="sq-dot" aria-hidden /> : null}
    </button>
  );
}

// ---------- Spaces ----------
export function SpacesPage() {
  const t = useT();
  const sids = useMyServerIds();
  const chans = useVisibleChannels(sids ?? []);
  const reads = useReadStates();
  const inbox = useInbox() ?? [];
  const muted = useMutedSpaces();
  const me = myUid();
  return (
    <div className="phone-page">
      <PageHead title={t('tab.spaces')}>
        <SquareButton label={t('nav.discover')} onClick={() => navigate('/discover')}>
          <Compass size={20} />
        </SquareButton>
        <SquareButton label={t('nav.addServer')} onClick={() => openOverlay({ kind: 'createServer' })}>
          <Plus size={20} />
        </SquareButton>
      </PageHead>
      {sids && !sids.length ? (
        <div className="page-empty">
          <p>{t('pp.noSpaces')}</p>
          <button type="button" className="btn btn-primary" onClick={() => openOverlay({ kind: 'createServer' })}>
            {t('nav.addServer')}
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => navigate('/discover')}>
            {t('nav.discover')}
          </button>
        </div>
      ) : (
        <ul className="space-cards">
          {(sids ?? []).map((sid) => {
            const list = chans[`channels:${sid}`] ?? [];
            const unread = list.some((c) => c.type !== 'voice' && isUnread(c, sid, reads, me));
            const mentions = inbox.filter((i) => i.serverId === sid && i.at > (reads?.[channelKey({ serverId: sid, channelId: i.channelId })] ?? 0)).length;
            return <SpaceCard key={sid} sid={sid} unread={unread} mentions={mentions} muted={muted.has(sid)} />;
          })}
        </ul>
      )}
    </div>
  );
}

function SpaceCard({ sid, unread, mentions, muted }: { sid: string; unread: boolean; mentions: number; muted: boolean }) {
  const t = useT();
  const s = useServer(sid);
  if (!s) return null;
  const sub = mentions ? (mentions === 1 ? t('rail.mention1') : t('rail.mentions', { n: mentions })) : muted ? t('mute.muted') : unread ? t('rail.new') : s.memberCount === 1 ? t('rail.member1') : t('rail.members', { n: s.memberCount });
  return (
    <li>
      <button type="button" className={['space-card', unread && !muted && 'is-unread', muted && 'is-muted'].filter(Boolean).join(' ')} style={{ '--hue': hueFor(sid) } as CSSProperties} onClick={() => navigate(`/channels/${sid}`)}>
        <ServerIcon name={s.name} icon={s.icon} id={sid} size={52} />
        <span className="space-card-text">
          <strong>{s.name}</strong>
          <span className={mentions ? 'is-hot' : unread && !muted ? 'is-new' : ''}>{sub}</span>
        </span>
        {mentions ? <span className="count-badge">{mentions}</span> : unread && !muted ? <span className="home-room-dot" aria-hidden /> : null}
        <ChevronRight size={18} className="space-card-go flip-rtl" aria-hidden />
      </button>
    </li>
  );
}

// ---------- Messages ----------
/** Your communities as a row of icons above the conversations. */
function MySpacesRow() {
  const t = useT();
  const sids = useMyServerIds();
  if (!sids?.length) return null;
  return (
    <div className="msg-spaces" aria-label={t('ex.communities')}>
      {sids.map((id) => (
        <SpaceBubble key={id} id={id} />
      ))}
      <button type="button" className="msg-space is-more" aria-label={t('ex.communities')} onClick={() => navigate('/channels/@me/spaces')}>
        <span>
          <ChevronRight size={20} className="flip-rtl" />
        </span>
      </button>
    </div>
  );
}
function SpaceBubble({ id }: { id: string }) {
  const s = useServer(id);
  if (!s) return null;
  return (
    <button type="button" className="msg-space" onClick={() => navigate(`/channels/${id}/home`)}>
      <ServerIcon name={s.name} icon={s.icon} id={id} size={52} />
      <span dir="auto">{s.name}</span>
    </button>
  );
}

export function MessagesPage() {
  const t = useT();
  const dms = useDms();
  const reads = useReadStates();
  const rels = useRelationships() ?? [];
  const inbox = useInbox() ?? [];
  const pending = rels.filter((r) => r.type === 'incoming').length;
  const unreadMentions = inbox.filter((i) => i.at > (reads?.[i.serverId ? `${i.serverId}:${i.channelId}` : `dm:${i.channelId}`] ?? 0)).length;
  const uid = myUid();
  const list = [...(dms ?? [])].sort((a, b) => b.lastMessageAt - a.lastMessageAt);
  const activity = useActivityUnread();
  return (
    <div className="phone-page">
      <PageHead title={t('tab.messages')}>
        <SquareButton label={t('act.title')} onClick={() => navigate('/channels/@me/activity')} dot={activity > 0}>
          <Bell size={20} />
        </SquareButton>
        <SquareButton label={t('c.search')} onClick={() => openOverlay({ kind: 'switcher' })}>
          <Search size={20} />
        </SquareButton>
        <SquareButton label={t('nav.newDm')} onClick={() => openOverlay({ kind: 'newDm' })}>
          <PenLine size={20} />
        </SquareButton>
      </PageHead>
      <MomentsStrip />
      <MySpacesRow />
      <div className="msg-chips">
        <button type="button" className="msg-chip" onClick={() => navigate('/channels/@me/friends')}>
          <Users size={16} aria-hidden /> {t('nav.friends')}
          {pending ? <span className="count-badge">{pending}</span> : null}
        </button>
        <button type="button" className="msg-chip" onClick={() => navigate('/channels/@me/mentions')}>
          <AtSign size={16} aria-hidden /> {t('nav.inbox')}
          {unreadMentions ? <span className="count-badge">{unreadMentions}</span> : null}
        </button>
        <button type="button" className="msg-chip" onClick={() => navigate('/channels/@me/lives')}>
          <Radio size={16} aria-hidden /> {t('live.title')}
        </button>
      </div>
      {dms && !list.length ? (
        <div className="page-empty">
          <p>{t('nav.noDms')}</p>
        </div>
      ) : (
        <ul className="catchup-dms">
          {list.map((d) => (
            <DmLine key={d.id} dm={d} unread={isDmUnread(d, reads, uid)} />
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- You ----------
const EARLY_UNTIL = Date.UTC(2027, 0, 1);

export function MePage() {
  const t = useT();
  const me = useMe();
  const wallet = useWallet();
  const now = now$.use();
  const locale = prefs.use((p) => p.locale);
  const moments = useMoments().find((g) => g.authorId === me?.id);
  if (!me) return null;
  const { level } = levelOf(me.xp);
  const streak = me.streak >= 2 && me.streakDay >= today() - 1 ? me.streak : 0;
  const badge = itemById(me.cosmetics.badge);
  const focus = activeFocus(me.focus, me.tz, now) ?? me.focus[0] ?? null;
  const nameColor = nameColorOf(me);
  return (
    <div className={legendOf(me) ? 'phone-page me-page has-legend' : 'phone-page me-page'}>
      {legendOf(me) ? (
        <div className="me-legend">
          <LegendScene fx={legendOf(me)!} />
        </div>
      ) : null}
      <div className="me-banner" style={{ '--banner': me.bannerColor, '--hue': hueFor(me.id) } as CSSProperties}>
        {legendOf(me) ? null : me.banner ? (
          <BannerArt user={me} image={me.banner} />
        ) : (
          <>
            <i />
            <i />
          </>
        )}
        <button type="button" className="sq-btn me-settings" aria-label={t('nav.settings')} onClick={() => openOverlay({ kind: 'userSettings' })}>
          <Settings size={20} />
        </button>
      </div>
      <div className="me-body">
        <div className="me-top">
          <span className="me-avatar">
            <Avatar user={me} size={86} />
          </span>
          <span className="me-pills">
            <span className="pill is-level">{t('lv.short', { n: level })}</span>
            <span className="pill">{t('pp.coins', { n: (wallet?.coins ?? 0).toLocaleString(locale === 'ar' ? 'ar' : 'en-US') })}</span>
          </span>
        </div>
        <div>
          <h1 className={['me-name', nameFxOf(me)].filter(Boolean).join(' ')} style={nameColor ? { color: nameColor } : undefined}>
            {me.displayName}
          </h1>
          <p className="me-handle">
            @{me.username}
            {me.pronouns ? ` · ${me.pronouns}` : ''}
          </p>
          {me.about ? (
            <p className="me-about" dir="auto">
              {me.about}
            </p>
          ) : null}
        </div>
        <div className="me-badges">
          {badge ? (
            <span className="chip">
              <BadgeIcon id={badge.id} /> {locale === 'ar' ? badge.ar : badge.en}
            </span>
          ) : null}
          {me.createdAt && me.createdAt < EARLY_UNTIL ? (
            <span className="chip">
              <Sparkles size={14} aria-hidden /> {t('lv.early')}
            </span>
          ) : null}
          {streak ? (
            <span className="chip">
              <Flame size={14} aria-hidden /> {t('lv.streak', { n: streak })}
            </span>
          ) : null}
        </div>
        {focus ? (
          <div className="me-card me-focus">
            <span className="me-focus-icon">
              <Moon size={20} aria-hidden />
            </span>
            <span className="me-focus-text">
              <strong>{t('focus.now', { name: focus.name })}</strong>
              <span>
                {clockLabel(focus.from, locale)} – {clockLabel(focus.to, locale)} · {focus.dms ? t('focus.dmsOnly') : t('focus.silent')}
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={focus.on}
              aria-label={t('focus.enable', { name: focus.name })}
              className={focus.on ? 'me-switch is-on' : 'me-switch'}
              onClick={() => saveFocus(me.focus.map((f) => (f.id === focus.id ? { ...f, on: !f.on } : f))).catch(toastError)}
            >
              <i />
            </button>
          </div>
        ) : (
          <button type="button" className="me-card me-focus" onClick={() => openOverlay({ kind: 'userSettings', tab: 'focus' })}>
            <span className="me-focus-icon">
              <Moon size={20} aria-hidden />
            </span>
            <span className="me-focus-text">
              <strong>{t('focus.title')}</strong>
              <span>{t('pp.focusSetup')}</span>
            </span>
          </button>
        )}
        <div className="me-grid">
          <button type="button" className="me-card" onClick={() => openOverlay({ kind: 'userSettings', tab: 'profile' })}>
            <span className="me-card-label">{t('pf.games')}</span>
            {me.games.length ? (
              <span className="me-games">
                {me.games.map((g) => (
                  <span key={g} dir="auto">
                    {g}
                  </span>
                ))}
              </span>
            ) : (
              <span className="me-muted">
                <Gamepad2 size={16} aria-hidden /> {t('pp.addGames')}
              </span>
            )}
          </button>
          <div className="me-card">
            <span className="me-card-label">{t('pp.status')}</span>
            <strong className="me-status" dir="auto">
              {me.customStatus || t(`status.${me.status === 'invisible' ? 'offline' : me.status}` as never)}
            </strong>
            <span className="me-meter">
              <i style={{ width: `${Math.round(levelOf(me.xp).progress * 100)}%` }} />
            </span>
          </div>
          <RankList user={me} />
          <div className="me-card me-wide">
            <span className="me-card-label">{t('pp.myMoments')}</span>
            <div className="me-moments">
              {(moments?.items ?? []).slice(-2).map((m) => (
                <button key={m.id} type="button" className="me-moment" style={m.thumb ? { backgroundImage: `url(${m.thumb})` } : { background: MOMENT_BGS[m.bg] }} onClick={() => openMoments(me.id)} aria-label={t('mo.open')}>
                  {!m.thumb && m.text ? <span dir="auto">{m.text}</span> : null}
                </button>
              ))}
              <button type="button" className="me-moment is-add" onClick={() => openNewMoment()} aria-label={t('mo.add')}>
                <Plus size={22} aria-hidden />
                <span>{t('mo.add')}</span>
              </button>
            </div>
          </div>
        </div>
        <nav className="me-links" aria-label={t('tab.me')}>
          <MeLink icon={<PenLine size={18} />} label={t('pp.editProfile')} onClick={() => openOverlay({ kind: 'userSettings', tab: 'profile' })} />
          <MeLink icon={<ShoppingBag size={18} />} label={t('eco.shop')} onClick={() => navigate('/channels/@me/shop')} />
          <MeLink icon={<Target size={18} />} label={t('eco.quests')} onClick={() => navigate('/channels/@me/quests')} />
          <MeLink icon={<Bookmark size={18} />} label={t('eco.saved')} onClick={() => navigate('/channels/@me/saved')} />
          <MeLink icon={<Settings size={18} />} label={t('nav.settings')} onClick={() => openOverlay({ kind: 'userSettings' })} />
        </nav>
      </div>
    </div>
  );
}

function MeLink({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" className="me-link" onClick={onClick}>
      <span className="me-link-icon" aria-hidden>
        {icon}
      </span>
      <span>{label}</span>
      <ChevronRight size={18} className="me-link-go flip-rtl" aria-hidden />
    </button>
  );
}
