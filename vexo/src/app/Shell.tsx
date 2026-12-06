import { Bell, BellRing, Clapperboard, Compass, Home, MessageCircle, Plus, Search, Settings, Share } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Avatar, Logo, ServerIcon, StatusDot } from '../components/Avatar';
import { cheerRanks } from '../components/Ranks';
import { announceReceived } from '../components/Gifts';
import { watchGifts } from '../data/gifts';
import { watchMyPayouts } from '../data/payouts';
import { AdminPayouts } from '../components/Earnings';
import { LivesPage } from './Live';
import { NewReelHost, openNewReel, ReelsPage } from './Reels';
import { ExplorePage } from './Explore';
import { ProfilePage } from './ProfilePage';
import { ActivityPage, useActivityUnread } from './Activity';
import { SettingsPage } from './SettingsPage';
import { ModerationPage, ReportHost } from '../components/Report';
import { openMenu, Tip, toast, toastError } from '../components/ui';
import { refreshVerified, resendVerification, setSpaceMuted, setStatus } from '../data/api';
import { syncStats, useWallet, watchWallet } from '../data/economy';
import { channelKey, isDmUnread, isUnread, useVisibleChannels, useDms, useInbox, useMutedSpaces, useMyServerIds, useReadStates, useRelationships, useServer, useUser } from '../data/hooks';
import { useMe, usePresence, useSession } from '../data/session';
import type { DmChannel, Status } from '../data/types';
import { useT } from '../lib/i18n';
import { enablePush, syncPush, usePush } from '../lib/push';
import { lastWasReplace, navigate, type Route } from '../lib/router';
import { ChannelView, DmView } from './Chat';
import { Discover } from './Discover';
import { FriendsPage } from './Friends';
import { CatchUp } from './CatchUp';
import { MePage, MessagesPage, SpacesPage } from './PhonePages';
import { MentionsPage, SavedPage } from './Inbox';
import { QuestsPage, ShopPage } from './Rewards';
import { Overlays } from './Overlays';
import { HomeSidebar, ServerSidebar } from './Sidebars';
import { mobile$, openOverlay, overlay$ } from './state';
import { Notifier } from './Notifier';
import { ScheduledSender } from './SendLater';
import { MomentsHost } from './Moments';
import { CallAudio, IncomingCalls, VoiceBar } from './Call';
import { useSwipePanes } from './useSwipePanes';
import { useMedia } from './Community';

export function Shell({ route }: { route: Route }) {
  const mobile = mobile$.use();
  const meId = useMe()?.id ?? null;
  useEffect(() => {
    watchWallet(meId);
    return () => watchWallet(null);
  }, [meId]);
  // Your level and streak, on your public profile.
  const wallet = useWallet();
  const meProfile = useMe();
  useEffect(() => {
    if (wallet && meProfile) syncStats(wallet, meProfile);
  }, [wallet, meProfile]);
  // Gifts sent to you: claim your share and show them, wherever you are.
  useEffect(() => watchGifts(meId, announceReceived), [meId]);
  // A refused cash-out request gives its coins back.
  useEffect(() => watchMyPayouts(meId, () => {}), [meId]);
  // A badge that just moved up a tier gets a cheer.
  useEffect(() => {
    if (meProfile) cheerRanks(meProfile);
  }, [meProfile]);
  // Notifications while Vexo is closed: keep this device's push token current.
  useEffect(() => {
    if (meId) syncPush();
  }, [meId]);
  const lastRoute = useRef('');
  const shellRef = useRef<HTMLDivElement>(null);
  useSwipePanes(shellRef);
  // On phones the tab bar shows on top-level pages, not inside a conversation.
  const phone = useMedia('(max-width: 768px)');
  const inConversation = (route.name === 'home' && !!route.dmId && !PAGES.includes(route.dmId)) || (route.name === 'server' && mobile === 'main' && route.channelId !== 'home');
  const tabbar = phone && !inConversation;
  // Home on a phone: your spaces down the side and the space you are in, as a full page.
  const hub = tabbar && mobile === 'nav' && route.name === 'server';

  // On phones, navigating to a conversation shows it. Switching spaces (a space with no room
  // picked yet) and redirects keep whatever is on screen.
  const key = JSON.stringify(route);
  useEffect(() => {
    if (route.name === 'server') rememberSpace(route.serverId);
    const keep = lastWasReplace || (route.name === 'server' && !route.channelId);
    if (lastRoute.current && lastRoute.current !== key && !keep) mobile$.set('main');
    lastRoute.current = key;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        overlay$.set(overlay$.get()?.kind === 'switcher' ? null : { kind: 'switcher' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  let sidebar: React.ReactNode = null;
  let main: React.ReactNode = null;
  if (route.name === 'home') {
    sidebar = <HomeSidebar activeDm={route.dmId} />;
    main =
      route.dmId === 'mentions' ? (
        <MentionsPage />
      ) : route.dmId === 'quests' ? (
        <QuestsPage />
      ) : route.dmId === 'shop' ? (
        <ShopPage />
      ) : route.dmId === 'saved' ? (
        <SavedPage />
      ) : route.dmId === 'friends' ? (
        <FriendsPage />
      ) : route.dmId === 'spaces' ? (
        <SpacesPage />
      ) : route.dmId === 'messages' ? (
        <MessagesPage />
      ) : route.dmId === 'you' ? (
        <MePage />
      ) : route.dmId === 'profile' ? (
        <ProfilePage key={typeof location !== 'undefined' ? location.search : ''} />
      ) : route.dmId === 'settings' ? (
        <SettingsPage />
      ) : route.dmId === 'moderation' ? (
        <ModerationPage />
      ) : route.dmId === 'activity' ? (
        <ActivityPage />
      ) : route.dmId === 'explore' ? (
        <ExplorePage />
      ) : route.dmId === 'reels' ? (
        <ReelsPage />
      ) : route.dmId === 'lives' ? (
        <LivesPage />
      ) : route.dmId === 'payouts' ? (
        <AdminPayouts />
      ) : route.dmId ? (
        <DmView dmId={route.dmId} key={route.dmId} />
      ) : (
        <CatchUp />
      );
  } else if (route.name === 'server') {
    sidebar = <ServerSidebar serverId={route.serverId} channelId={route.channelId} />;
    main = <ChannelView serverId={route.serverId} channelId={route.channelId} threadId={route.threadId} key={route.serverId} />;
  } else if (route.name === 'discover') {
    sidebar = <HomeSidebar />;
    main = <Discover />;
  }

  return (
    <div className={['shell', tabbar && 'has-tabbar', hub && 'is-hub'].filter(Boolean).join(' ')} data-pane={mobile} ref={shellRef}>
      <div className="vibe-aurora" aria-hidden>
        <i />
        <i />
        <i />
      </div>
      <ServerRail route={route} />
      {hub ? <HubBar /> : null}
      <aside className="sidebar">
        <div className="sidebar-scroll">{sidebar}</div>
        <VoiceBar />
        <UserPanel />
      </aside>
      <div className="main">
        <VerifyBanner />
        <PushBanner />
        {main}
      </div>
      <button type="button" className="pane-scrim" aria-hidden tabIndex={-1} onClick={() => mobile$.set('main')} />
      <Overlays />
      <Notifier />
      <ScheduledSender />
      <MomentsHost />
      <IncomingCalls />
      <CallAudio />
      {tabbar ? <TabBar route={route} pane={mobile} /> : null}
      <NewReelHost />
      <ReportHost />
    </div>
  );
}

/** Phones: the four main places, at the bottom of top-level pages (hidden inside a conversation). */
/** Pages under /channels/@me that are not conversations. */
const PAGES = ['settings', 'moderation', 'activity', 'profile', 'explore', 'reels', 'lives', 'payouts', 'mentions', 'quests', 'shop', 'saved', 'friends', 'spaces', 'messages', 'you'];

/** The space you were last in, so Home opens there. */
const SPACE_KEY = 'vibe.lastSpace';
function rememberSpace(sid: string) {
  try {
    localStorage.setItem(SPACE_KEY, sid);
  } catch {
    /* private mode */
  }
}
function lastSpace(): string | null {
  try {
    return localStorage.getItem(SPACE_KEY);
  } catch {
    return null;
  }
}

/** Phones, at the top of Home: reels, search, and your messages with how many are unread. */
function HubBar() {
  const t = useT();
  const me = useMe();
  const dms = useDms();
  const reads = useReadStates();
  const unread = (dms ?? []).filter((d) => isDmUnread(d, reads, me?.id ?? '')).length;
  return (
    <div className="hub-bar">
      <Logo size={30} wordmark />
      <span className="hub-bar-tools">
        <button type="button" className="hub-btn" aria-label={t('tab.reels')} onClick={() => navigate('/channels/@me/reels')}>
          <Clapperboard size={20} />
        </button>
        <button type="button" className="hub-btn" aria-label={t('rail.search')} onClick={() => overlay$.set({ kind: 'switcher' })}>
          <Search size={20} />
        </button>
        <button type="button" className="hub-btn" aria-label={t('tab.messages')} onClick={() => navigate('/channels/@me/messages')}>
          <MessageCircle size={20} />
          {unread ? <b className="tab-badge">{unread > 99 ? '99+' : unread}</b> : null}
        </button>
      </span>
    </div>
  );
}

function TabBar({ route, pane }: { route: Route; pane: string }) {
  const t = useT();
  const me = useMe();
  const ids = useMyServerIds();
  const activity = useActivityUnread();
  const page = route.name === 'home' ? route.dmId ?? '' : '';
  // VIBE: Home (your spaces), Explore, the glowing ＋, Notifications, Profile.
  const active =
    route.name === 'server' && (pane === 'nav' || route.channelId === 'home')
      ? 'home'
      : page === 'explore' || page === 'lives' || page === 'spaces' || page === 'reels' || route.name === 'discover'
        ? 'explore'
        : page === 'activity'
          ? 'alerts'
          : page === 'you' || page === 'profile'
            ? 'me'
            : '';
  const go = (to: string) => () => {
    mobile$.set('main');
    navigate(to);
  };
  const home = () => {
    const mine = ids ?? [];
    const sid = route.name === 'server' ? route.serverId : mine.find((x) => x === lastSpace()) ?? mine[0];
    if (!sid) return go('/channels/@me/spaces')();
    mobile$.set('nav');
    if (route.name !== 'server' || route.serverId !== sid) navigate(`/channels/${sid}`);
  };
  const tabs = [
    { id: 'home', label: t('tab.home'), icon: <Home size={22} />, go: home },
    { id: 'explore', label: t('tab.explore'), icon: <Compass size={22} />, go: go('/channels/@me/explore') },
    { id: 'create', label: t('reel.new'), icon: <Plus size={26} strokeWidth={2.6} />, go: openNewReel },
    {
      id: 'alerts',
      label: t('tab.alerts'),
      icon: (
        <span className="tab-icon">
          <Bell size={22} />
          {activity ? <b className="tab-badge">{activity > 99 ? '99+' : activity}</b> : null}
        </span>
      ),
      go: go('/channels/@me/activity'),
    },
    { id: 'me', label: t('tab.profile'), icon: <Avatar user={me} size={24} noFrame />, go: go('/channels/@me/profile') },
  ];
  return (
    <nav className="tabbar" aria-label={t('tab.label')} style={{ '--i': Math.max(0, tabs.findIndex((x) => x.id === active)) } as CSSProperties} data-active={active || 'none'}>
      <span className="tab-glow" aria-hidden />
      {tabs.map((x) => (
        <button key={x.id} type="button" className={['tab', x.id === active && 'is-on', x.id === 'create' && 'tab-create'].filter(Boolean).join(' ')} aria-current={x.id === active ? 'page' : undefined} aria-label={x.label} onClick={x.go}>
          {x.icon}
          {x.id === 'create' ? null : <span>{x.label}</span>}
        </button>
      ))}
    </nav>
  );
}

function RailItem({
  label,
  sub,
  active,
  unread,
  badge,
  onClick,
  children,
  onContextMenu,
  variant,
  muted,
}: {
  label: string;
  /** A second line under the name on wide screens: status, unread, members. */
  sub?: string;
  active?: boolean;
  unread?: boolean;
  badge?: number;
  onClick: () => void;
  children: React.ReactNode;
  onContextMenu?: (e: React.MouseEvent) => void;
  variant?: 'action';
  muted?: boolean;
}) {
  return (
    <div className={['rail-item', active && 'is-active', unread && 'is-unread', variant === 'action' && 'is-action', muted && 'is-muted'].filter(Boolean).join(' ')}>
      <Tip label={label} side="right">
        <button type="button" className="rail-btn" onClick={onClick} onContextMenu={onContextMenu} aria-label={label} aria-current={active ? 'page' : undefined}>
          {children}
          <span className="rail-label" aria-hidden>
            <span className="rail-name">{label}</span>
            {sub ? <span className="rail-sub">{sub}</span> : null}
          </span>
        </button>
      </Tip>
      {badge ? <span className="badge rail-badge">{badge > 99 ? '99+' : badge}</span> : unread ? <span className="rail-dot" aria-hidden /> : null}
    </div>
  );
}

function RailServer({ sid, active, unread, mentions, muted }: { sid: string; active: boolean; unread: boolean; mentions: number; muted: boolean }) {
  const server = useServer(sid);
  const t = useT();
  if (server === undefined) return <div className="rail-item"><span className="rail-skel" /></div>;
  if (server === null) return null;
  return (
    <RailItem
      label={server.name}
      sub={mentions ? (mentions === 1 ? t('rail.mention1') : t('rail.mentions', { n: mentions })) : muted ? t('mute.muted') : unread ? t('rail.new') : (server.memberCount === 1 ? t('rail.member1') : t('rail.members', { n: server.memberCount }))}
      active={active}
      unread={unread && !muted}
      muted={muted}
      badge={mentions}
      onClick={() => navigate(`/channels/${sid}`)}
      onContextMenu={(e) =>
        openMenu(e, [
          { label: t('sv.invite'), onSelect: () => openOverlay({ kind: 'invite', serverId: sid }) },
          { label: t('sv.settings'), onSelect: () => openOverlay({ kind: 'serverSettings', serverId: sid }) },
          { label: muted ? t('mute.unmute') : t('mute.mute'), onSelect: () => setSpaceMuted(sid, !muted).catch(toastError) },
        ])
      }
    >
      <ServerIcon name={server.name} icon={server.icon} id={sid} size={48} />
    </RailItem>
  );
}

function RailDm({ dm, count }: { dm: DmChannel; count: number }) {
  const t = useT();
  const me = useMe();
  const otherId = dm.members.find((m) => m !== me?.id) ?? '';
  const other = useUser(dm.type === 'dm' ? otherId : null);
  const name = dm.type === 'group' ? dm.name || 'Group' : other?.displayName ?? '…';
  return (
    <RailItem label={name} sub={t('rail.newDm')} badge={count} unread onClick={() => navigate(`/channels/@me/${dm.id}`)}>
      {dm.type === 'dm' ? <Avatar user={other} size={48} /> : <ServerIcon name={name} icon={dm.icon} id={dm.id} size={48} />}
    </RailItem>
  );
}

function ServerRail({ route }: { route: Route }) {
  const t = useT();
  const me = useMe();
  const ids = useMyServerIds() ?? [];
  const channels = useVisibleChannels(ids);
  const reads = useReadStates();
  const inbox = useInbox() ?? [];
  const dms = useDms() ?? [];
  const rels = useRelationships() ?? [];
  const pending = rels.filter((r) => r.type === 'incoming').length;
  const muted = useMutedSpaces();

  const unreadDms = useMemo(
    () => dms.filter((d) => isDmUnread(d, reads, me?.id ?? '')),
    [dms, reads, me?.id],
  );

  const serverState = useMemo(() => {
    const out: Record<string, { unread: boolean; mentions: number }> = {};
    for (const sid of ids) {
      const list = channels[`channels:${sid}`] ?? [];
      const unread = list.some((c) => isUnread(c, sid, reads, me?.id ?? ''));
      const mentions = inbox.filter((i) => i.serverId === sid && i.at > (reads?.[channelKey({ serverId: sid, channelId: i.channelId })] ?? 0)).length;
      out[sid] = { unread, mentions };
    }
    return out;
  }, [ids, channels, reads, inbox, me?.id]);

  const totalUnread = unreadDms.length + pending + Object.values(serverState).reduce((n, s) => n + s.mentions, 0);
  useEffect(() => {
    document.title = totalUnread ? `(${totalUnread}) VIBE` : 'VIBE';
  }, [totalUnread]);

  const homeActive = route.name === 'home';
  return (
    <nav className="rail" aria-label="Servers">
      <div className="rail-scroll">
        <div className="rail-brand" aria-hidden>
          <Logo size={26} />
          <span>VIBE</span>
        </div>
        <RailItem
          label={t('nav.home')}
          sub={pending ? t('rail.requests', { n: pending }) : unreadDms.length ? t('rail.dms', { n: unreadDms.length }) : t('rail.homeSub')}
          active={homeActive}
          badge={pending || undefined}
          onClick={() => navigate('/channels/@me')}
        >
          <span className="rail-home">
            <Logo size={28} />
          </span>
        </RailItem>
        <RailItem label={t('rail.search')} sub="Ctrl K" variant="action" onClick={() => overlay$.set({ kind: 'switcher' })}>
          <span className="rail-action">
            <Search size={20} />
          </span>
        </RailItem>
        {unreadDms.slice(0, 5).map((d) => (
          <RailDm key={d.id} dm={d} count={1} />
        ))}
        <div className="rail-sep" role="separator" />
        <p className="rail-heading">{t('rail.spaces')}</p>
        {ids.map((sid) => (
          <RailServer key={sid} sid={sid} active={route.name === 'server' && route.serverId === sid} unread={serverState[sid]?.unread ?? false} mentions={serverState[sid]?.mentions ?? 0} muted={muted.has(sid)} />
        ))}
        <RailItem label={t('nav.addServer')} variant="action" onClick={() => openOverlay({ kind: 'createServer' })}>
          <span className="rail-action">
            <Plus size={22} />
          </span>
        </RailItem>
        <RailItem label={t('nav.discover')} variant="action" active={route.name === 'discover'} onClick={() => navigate('/discover')}>
          <span className="rail-action">
            <Compass size={22} />
          </span>
        </RailItem>
      </div>
    </nav>
  );
}

function UserPanel() {
  const t = useT();
  const me = useMe();
  const presence = usePresence(me);
  const anchor = useRef<HTMLButtonElement>(null);
  if (!me) return null;
  const statuses: { s: Status; p: 'online' | 'idle' | 'dnd' | 'offline'; sub?: string }[] = [
    { s: 'online', p: 'online' },
    { s: 'idle', p: 'idle' },
    { s: 'dnd', p: 'dnd', sub: t('status.dndSub') },
    { s: 'invisible', p: 'offline', sub: t('status.invisibleSub') },
  ];
  const openStatus = () => {
    const r = anchor.current!.getBoundingClientRect();
    openMenu(
      new DOMRect(r.left, r.top - 8, r.width, 0),
      [
        ...statuses.map((x) => ({
          label: t(`status.${x.s}` as const),
          hint: x.sub,
          icon: <StatusDot presence={x.p} size={10} />,
          checked: undefined,
          onSelect: () => setStatus(x.s).catch(() => {}),
        })),
        { separator: true },
        { label: me.customStatus ? `“${me.customStatus}”` : t('status.custom'), onSelect: () => openOverlay({ kind: 'customStatus' }) },
      ],
    );
  };
  return (
    <div className="user-panel">
      <button ref={anchor} type="button" className="user-panel-me" onClick={openStatus} aria-label={t(`status.${presence === 'offline' ? 'invisible' : presence}` as never)}>
        <Avatar user={me} size={34} status />
        <span className="user-panel-text">
          <span className="user-panel-name">{me.displayName}</span>
          <span className="user-panel-sub">{me.customStatus || `@${me.username}`}</span>
        </span>
      </button>
      <Tip label={t('nav.settings')}>
        <button type="button" className="icon-btn" aria-label={t('nav.settings')} onClick={() => openOverlay({ kind: 'userSettings' })}>
          <Settings size={18} />
        </button>
      </Tip>
    </div>
  );
}

/** Reminds email sign-ups to confirm their address. */
const PUSH_ASKED = 'vexo:pushAsked';

/** Asks once to turn on notifications that arrive while Vexo is closed. */
function PushBanner() {
  const t = useT();
  const state = usePush();
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(PUSH_ASKED) === '1' || localStorage.getItem('vexo:push') === '0';
    } catch {
      return true;
    }
  });
  const [busy, setBusy] = useState(false);
  if (hidden || (state !== 'off' && state !== 'install')) return null;
  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(PUSH_ASKED, '1');
    } catch {
      /* ignore */
    }
  };
  return (
    <div className="verify-bar is-quiet" role="status">
      <span className="verify-text push-text">
        {state === 'install' ? <Share size={16} aria-hidden /> : <BellRing size={16} aria-hidden />}
        {state === 'install' ? t('push.bannerInstall') : t('push.banner')}
      </span>
      <span className="verify-actions">
        {state === 'off' ? (
          <button
            type="button"
            className="verify-btn is-strong"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const s = await enablePush();
                if (s === 'on') {
                  toast(t('push.on'), 'success');
                  dismiss();
                } else if (s === 'denied') dismiss();
              } catch (e) {
                toastError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('push.turnOn')}
          </button>
        ) : null}
        <button type="button" className="verify-x" aria-label={t('c.close')} onClick={dismiss}>
          ×
        </button>
      </span>
    </div>
  );
}

function VerifyBanner() {
  const t = useT();
  const { user } = useSession();
  const [hidden, setHidden] = useState(() => {
    try {
      return sessionStorage.getItem('vexo:verifyHidden') === '1';
    } catch {
      return false;
    }
  });
  const [busy, setBusy] = useState(false);
  const isPassword = !!user?.providerData.some((p) => p.providerId === 'password');
  if (!user || !isPassword || user.emailVerified || hidden) return null;
  return (
    <div className="verify-bar" role="status">
      <span className="verify-text">{t('verify.text', { email: user.email ?? '' })}</span>
      <span className="verify-actions">
        <button
          type="button"
          className="verify-btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await resendVerification();
              toast(t('verify.sent'), 'success');
            } catch (e) {
              toastError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          {t('verify.resend')}
        </button>
        <button
          type="button"
          className="verify-btn is-strong"
          onClick={async () => {
            const ok = await refreshVerified().catch(() => false);
            toast(ok ? t('verify.ok') : t('verify.notYet'), ok ? 'success' : 'info');
          }}
        >
          {t('verify.check')}
        </button>
        <button
          type="button"
          className="verify-x"
          aria-label={t('c.close')}
          onClick={() => {
            setHidden(true);
            try {
              sessionStorage.setItem('vexo:verifyHidden', '1');
            } catch {
              /* ignore */
            }
          }}
        >
          ×
        </button>
      </span>
    </div>
  );
}
