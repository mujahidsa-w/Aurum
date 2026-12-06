import { AtSign, BellOff, Bookmark, ChevronDown, EyeOff, Lock, Coins, Hash, Megaphone, MessagesSquare, Plus, Settings, ShoppingBag, Sparkles, Star, Sun, Target, UserPlus, Users, Volume2, X, Radio, Clapperboard } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Avatar, GroupAvatar, hueFor, ServerIcon } from '../components/Avatar';
import { confirmDialog, openMenu, Tip, toast, toastError, type MenuItem } from '../components/ui';
import { forgetServer, leaveServer, markRead, markServerRead, setSpaceMuted } from '../data/api';
import {
  isDmUnread,
  isUnread,
  permsFor,
  useChannels,
  useDms,
  useInbox,
  useMember,
  canSeeRoom,
  writeBlock,
  useMutedSpaces,
  useReadStates,
  useRelationships,
  useServer,
  useUser,
  useUsers,
} from '../data/hooks';
import { myUid, useMe } from '../data/session';
import { MSG_GOAL, progress, REACT_GOAL, useWallet } from '../data/economy';
import type { Channel, DmChannel } from '../data/types';
import { db } from '../firebase';
import { joinRoom, voiceRoom } from '../lib/call';
import { t as tr, useT } from '../lib/i18n';
import { navigate } from '../lib/router';
import { VoiceChannelPeople } from './Call';
import { WatchLine } from './Watch';
import { categoryMenuItems, Hold, roomMenuItems, showActions } from './RoomSettings';
import { EventsRow, WelcomeModal, wasWelcomed } from './Community';
import { lastChannel, mobile$, openOverlay, rememberChannel } from './state';

// ---------- Home ----------
function SideLink({ to, active, icon, label, badge, extra }: { to: string; active: boolean; icon: React.ReactNode; label: string; badge?: number; extra?: React.ReactNode }) {
  return (
    <a
      href={`/channels/@me/${to}`}
      className={['side-link', active && 'is-active'].filter(Boolean).join(' ')}
      onClick={(e) => {
        e.preventDefault();
        navigate(`/channels/@me/${to}`);
      }}
    >
      {icon}
      <span className="side-link-label">{label}</span>
      {badge ? <span className="badge">{badge}</span> : extra}
    </a>
  );
}

export function HomeSidebar({ activeDm }: { activeDm?: string }) {
  const t = useT();
  const dms = useDms();
  const rels = useRelationships() ?? [];
  const inbox = useInbox() ?? [];
  const reads = useReadStates();
  const pending = rels.filter((r) => r.type === 'incoming').length;
  const wallet = useWallet();
  const prog = progress(wallet);
  const claimable = wallet ? (prog.checkedIn ? 0 : 1) + (prog.msgs >= MSG_GOAL && !prog.claimedMsgs ? 1 : 0) + (prog.reacted >= REACT_GOAL && !prog.claimedReact ? 1 : 0) : 0;
  const [hidden, setHidden] = useState<Record<string, number>>(() => {
    try {
      return JSON.parse(localStorage.getItem('vexo:closedDms') || '{}');
    } catch {
      return {};
    }
  });
  const hide = (id: string) => {
    const next = { ...hidden, [id]: Date.now() };
    setHidden(next);
    try {
      localStorage.setItem('vexo:closedDms', JSON.stringify(next));
    } catch {
      /* ignore */
    }
    if (activeDm === id) navigate('/channels/@me');
  };
  const visible = (dms ?? []).filter((d) => d.id === activeDm || !hidden[d.id] || d.lastMessageAt > hidden[d.id]);
  const unreadMentions = inbox.filter((i) => i.at > (reads?.[i.serverId ? `${i.serverId}:${i.channelId}` : `dm:${i.channelId}`] ?? 0)).length;
  return (
    <div className="side-home">
      <div className="side-header">
        <button type="button" className="side-search" onClick={() => openOverlay({ kind: 'switcher' })}>
          {t('nav.findConversation')}
        </button>
      </div>
      <div className="side-body">
        <a
          href="/channels/@me"
          className={['side-link', (!activeDm || activeDm === '') && 'is-active'].filter(Boolean).join(' ')}
          onClick={(e) => {
            e.preventDefault();
            navigate('/channels/@me');
          }}
        >
          <Sun size={20} aria-hidden />
          <span className="side-link-label">{t('cu.title')}</span>
        </a>
        <a
          href="/channels/@me/friends"
          className={['side-link', activeDm === 'friends' && 'is-active'].filter(Boolean).join(' ')}
          onClick={(e) => {
            e.preventDefault();
            navigate('/channels/@me/friends');
          }}
        >
          <Users size={20} aria-hidden />
          <span className="side-link-label">{t('nav.friends')}</span>
          {pending ? <span className="badge">{pending}</span> : null}
        </a>
        <a
          href="/channels/@me/reels"
          className={['side-link', activeDm === 'reels' && 'is-active'].filter(Boolean).join(' ')}
          onClick={(e) => {
            e.preventDefault();
            navigate('/channels/@me/reels');
          }}
        >
          <Clapperboard size={20} aria-hidden />
          <span className="side-link-label">{t('reel.title')}</span>
        </a>
        <a
          href="/channels/@me/lives"
          className={['side-link', activeDm === 'lives' && 'is-active'].filter(Boolean).join(' ')}
          onClick={(e) => {
            e.preventDefault();
            navigate('/channels/@me/lives');
          }}
        >
          <Radio size={20} aria-hidden />
          <span className="side-link-label">{t('live.title')}</span>
        </a>
        <a
          href="/channels/@me/mentions"
          className={['side-link', activeDm === 'mentions' && 'is-active'].filter(Boolean).join(' ')}
          onClick={(e) => {
            e.preventDefault();
            navigate('/channels/@me/mentions');
          }}
        >
          <AtSign size={20} aria-hidden />
          <span className="side-link-label">{t('nav.inbox')}</span>
          {unreadMentions ? <span className="badge">{unreadMentions}</span> : null}
        </a>
        <SideLink to="quests" active={activeDm === 'quests'} icon={<Target size={20} aria-hidden />} label={t('eco.quests')} badge={claimable || undefined} />
        <SideLink to="shop" active={activeDm === 'shop'} icon={<ShoppingBag size={20} aria-hidden />} label={t('eco.shop')} extra={wallet ? <span className="side-coins"><Coins size={13} aria-hidden />{wallet.coins}</span> : null} />
        <SideLink to="saved" active={activeDm === 'saved'} icon={<Bookmark size={20} aria-hidden />} label={t('eco.saved')} />
        <div className="side-section">
          <span>{t('nav.dms')}</span>
          <Tip label={t('nav.newDm')}>
            <button type="button" className="icon-btn icon-btn-sm" aria-label={t('nav.newDm')} onClick={() => openOverlay({ kind: 'newDm' })}>
              <Plus size={16} />
            </button>
          </Tip>
        </div>
        {dms === undefined ? (
          <div className="side-skel">
            {[0, 1, 2].map((i) => (
              <span key={i} className="skel-row" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <p className="side-empty">{t('nav.noDms')}</p>
        ) : (
          <ul className="dm-list">
            {visible.map((d) => (
              <DmRow key={d.id} dm={d} active={d.id === activeDm} unread={isDmUnread(d, reads, myUid())} onHide={() => hide(d.id)} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function useDmTitle(dm: DmChannel | null | undefined) {
  const me = useMe();
  const others = (dm?.members ?? []).filter((m) => m !== me?.id);
  const users = useUsers(dm?.type === 'group' ? others.slice(0, 6) : []);
  const other = useUser(dm?.type === 'dm' ? others[0] : null);
  if (!dm) return { name: '…', other: null, others };
  if (dm.type === 'dm') return { name: other?.displayName ?? '…', other, others };
  const names = others
    .slice(0, 6)
    .map((id) => users[`users/${id}`]?.displayName)
    .filter(Boolean)
    .join(', ');
  return { name: dm.name || names || tr('dm.members', { n: dm.members.length }), other: null, others };
}

function DmRow({ dm, active, unread, onHide }: { dm: DmChannel; active: boolean; unread: boolean; onHide: () => void }) {
  const t = useT();
  const { name, other } = useDmTitle(dm);
  return (
    <li className={['dm-row', active && 'is-active', unread && 'is-unread'].filter(Boolean).join(' ')}>
      <a
        href={`/channels/@me/${dm.id}`}
        className="dm-link"
        onClick={(e) => {
          e.preventDefault();
          navigate(`/channels/@me/${dm.id}`);
        }}
      >
        {dm.type === 'dm' ? <Avatar user={other} size={32} status /> : <GroupAvatar ids={dm.members} icon={dm.icon} name={name} size={32} />}
        <span className="dm-text">
          <span className="dm-name">{name}</span>
          {dm.type === 'group' ? (
            <span className="dm-sub">{t('dm.members', { n: dm.members.length })}</span>
          ) : other?.customStatus ? (
            <span className="dm-sub">{other.customStatus}</span>
          ) : null}
        </span>
      </a>
      <button type="button" className="dm-close icon-btn icon-btn-sm" aria-label={t('dm.close')} onClick={onHide}>
        <X size={14} />
      </button>
    </li>
  );
}

// ---------- Server ----------
export function ServerSidebar({ serverId, channelId }: { serverId: string; channelId?: string }) {
  const t = useT();
  const server = useServer(serverId);
  const me = myUid();
  const member = useMember(serverId, me);
  const allChannels = useChannels(member ? serverId : null);
  const channels = useMemo(() => allChannels?.filter((c) => canSeeRoom(server, member, c, me)), [allChannels, server, member, me]);
  const reads = useReadStates();
  const inbox = useInbox() ?? [];
  const perms = permsFor(server, member);
  const canManage = perms.has('manageChannels');
  const muted = useMutedSpaces();
  // New members see the server's welcome screen once.
  const [welcome, setWelcome] = useState(false);
  useEffect(() => {
    if (server?.welcome?.enabled && member && server.ownerId !== me && !wasWelcomed(serverId)) setWelcome(true);
  }, [server?.welcome?.enabled, member, server?.ownerId, me, serverId]);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem(`vexo:collapsed:${serverId}`) || '{}');
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(`vexo:collapsed:${serverId}`, JSON.stringify(collapsed));
    } catch {
      /* ignore */
    }
  }, [collapsed, serverId]);

  // Not a member any more (kicked or server deleted): drop it from the rail,
  // after confirming with the server (a fresh join can be refused once).
  useEffect(() => {
    if (server !== null && member !== null) return;
    const id = setTimeout(async () => {
      const [s, m] = await Promise.all([
        getDoc(doc(db, 'servers', serverId)).catch(() => null),
        getDoc(doc(db, 'servers', serverId, 'members', myUid())).catch(() => null),
      ]);
      if (!s?.exists() || !m?.exists()) forgetServer(serverId);
    }, 2500);
    return () => clearTimeout(id);
  }, [server, member, serverId]);

  // Choose a channel when none is in the URL.
  useEffect(() => {
    if (!channels || !allChannels) return;
    if (channelId === 'home') rememberChannel(serverId, 'home');
    // A room that exists but is hidden from you stays: it says it is private.
    else if (!channelId || !allChannels.some((c) => c.id === channelId)) {
      // First visit: the space's front page; after that, wherever you were.
      const remembered = lastChannel(serverId);
      const pick = channels.find((c) => c.id === remembered)?.id ?? 'home';
      navigate(`/channels/${serverId}/${pick}`, { replace: true });
    } else rememberChannel(serverId, channelId);
  }, [channels, allChannels, channelId, serverId, server?.categories]);

  const groups = useMemo(() => {
    const cats = server?.categories ?? [];
    const list = channels ?? [];
    const known = new Set(cats.map((c) => c.id));
    const loose = list.filter((c) => !c.categoryId || !known.has(c.categoryId));
    return [{ id: null as string | null, name: '', channels: loose }, ...cats.map((c) => ({ id: c.id as string | null, name: c.name, channels: list.filter((ch) => ch.categoryId === c.id) }))];
  }, [server?.categories, channels]);

  if (server === undefined || member === undefined) {
    return (
      <div className="side-server">
        <div className="side-header">
          <span className="skel-line" style={{ width: '60%' }} />
        </div>
        <div className="side-skel">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className="skel-row" />
          ))}
        </div>
      </div>
    );
  }
  if (!server || !member) return null;

  const isOwner = server.ownerId === me;
  const headerMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    const items: MenuItem[] = [{ label: t('sv.invite'), icon: <UserPlus size={16} />, onSelect: () => openOverlay({ kind: 'invite', serverId }) }];
    if (perms.has('manageServer') || perms.has('manageRoles') || perms.has('kick') || perms.has('ban') || isOwner)
      items.push({ label: t('sv.settings'), icon: <Settings size={16} />, onSelect: () => openOverlay({ kind: 'serverSettings', serverId }) });
    if (canManage) {
      items.push({ label: t('sv.createChannel'), icon: <Plus size={16} />, onSelect: () => openOverlay({ kind: 'channel', serverId, categoryId: null }) });
      items.push({ label: t('sv.createCategory'), icon: <Plus size={16} />, onSelect: () => openOverlay({ kind: 'category', serverId }) });
    }
    if (server.welcome?.enabled) items.push({ label: t('wl.show'), icon: <Sparkles size={16} />, onSelect: () => setWelcome(true) });
    items.push({ separator: true });
    items.push({ label: t('sv.nickname'), onSelect: () => openOverlay({ kind: 'nickname', serverId }) });
    items.push({ label: t('ch.markRead'), onSelect: () => markServerRead(serverId, (channels ?? []).map((c) => c.id)) });
    items.push({ label: muted.has(serverId) ? t('mute.unmute') : t('mute.mute'), icon: <BellOff size={16} />, onSelect: () => setSpaceMuted(serverId, !muted.has(serverId)).catch(toastError) });
    if (!isOwner) {
      items.push({ separator: true });
      items.push({
        label: t('sv.leave'),
        danger: true,
        onSelect: async () => {
          if (await confirmDialog({ title: t('sv.leave'), body: t('sv.leaveConfirm', { name: server.name }), danger: true, confirmLabel: t('sv.leave') })) {
            try {
              await leaveServer(serverId);
              navigate('/channels/@me');
            } catch (err) {
              toastError(err);
            }
          }
        },
      });
    }
    openMenu(e.currentTarget.getBoundingClientRect(), items, 'start');
  };

  return (
    <div className="side-server">
      {welcome && server.welcome?.enabled && channels ? <WelcomeModal server={server} channels={channels} onClose={() => setWelcome(false)} /> : null}
      <div className="space-cover" style={{ '--hue': hueFor(server.id) } as CSSProperties} aria-hidden>
        <i />
        <i />
      </div>
      <div className="space-head">
        <ServerIcon name={server.name} icon={server.icon} id={server.id} size={52} />
        <button type="button" className="server-header-btn" onClick={headerMenu} aria-haspopup="menu">
          <span className="server-header-name">{server.name}</span>
          <ChevronDown size={18} aria-hidden />
        </button>
        <p className="space-meta">{(server.memberCount === 1 ? t('rail.member1') : t('rail.members', { n: server.memberCount }))}</p>
      </div>
      <div className="side-body channels">
        <button type="button" className={channelId === 'home' ? 'side-link home-link-side is-active' : 'side-link home-link-side'} aria-current={channelId === 'home' ? 'page' : undefined} onClick={() => {
            navigate(`/channels/${serverId}/home`);
            mobile$.set('main');
          }}>
          <Star size={18} aria-hidden />
          <span>{t('home.title')}</span>
        </button>
        {channels ? <EventsRow server={server} channels={channels} canManage={perms.has('manageServer')} /> : null}
        {channels === undefined ? (
          <div className="side-skel">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="skel-row" />
            ))}
          </div>
        ) : (
          groups.map((g) => {
            const isCollapsed = g.id ? collapsed[g.id] : false;
            const shown = isCollapsed ? g.channels.filter((c) => c.id === channelId || isUnread(c, serverId, reads, me)) : g.channels;
            if (!g.id && g.channels.length === 0) return null;
            if (g.id && g.channels.length === 0 && !canManage) return null;
            return (
              <section key={g.id ?? 'loose'} className="channel-group">
                {g.id ? (
                  <Hold
                    as="div"
                    className="category"
                    onMenu={(at) => {
                      const category = server.categories.find((c) => c.id === g.id);
                      if (!category) return;
                      showActions(
                        at,
                        category.name,
                        categoryMenuItems({
                          server,
                          category,
                          channels: allChannels ?? [],
                          canManage,
                          collapsed: !!isCollapsed,
                          onToggle: () => setCollapsed((c) => ({ ...c, [g.id!]: !c[g.id!] })),
                          markRead: () => markServerRead(serverId, g.channels.map((c) => c.id)),
                          t,
                        }),
                      );
                    }}
                  >
                    <button type="button" className="category-btn" aria-expanded={!isCollapsed} onClick={() => setCollapsed((c) => ({ ...c, [g.id!]: !c[g.id!] }))}>
                      <ChevronDown size={12} className="category-chev" aria-hidden />
                      <span>{g.name}</span>
                    </button>
                    {canManage ? (
                      <Tip label={t('sv.createChannel')}>
                        <button type="button" className="icon-btn icon-btn-sm category-add" aria-label={t('sv.createChannel')} onClick={() => openOverlay({ kind: 'channel', serverId, categoryId: g.id })}>
                          <Plus size={16} />
                        </button>
                      </Tip>
                    ) : null}
                  </Hold>
                ) : null}
                <ul className="channel-list">
                  {shown.map((c) => {
                    const unread = isUnread(c, serverId, reads, me);
                    const mentions = inbox.filter((i) => i.serverId === serverId && i.channelId === c.id && i.at > (reads?.[`${serverId}:${c.id}`] ?? 0)).length;
                    const Icon = c.type === 'announcement' ? Megaphone : c.type === 'voice' ? Volume2 : c.type === 'forum' ? MessagesSquare : Hash;
                    const voice = c.type === 'voice';
                    return (
                      <Hold
                        key={c.id}
                        className={['channel', c.id === channelId && 'is-active', unread && 'is-unread'].filter(Boolean).join(' ')}
                        onMenu={(at) =>
                          showActions(
                            at,
                            `${c.type === 'voice' ? '' : '#'}${c.name}`,
                            roomMenuItems({ server, channel: c, channels: allChannels ?? [], canManage, canModerate: perms.has('manageMessages'), t, markRead: () => markRead({ serverId, channelId: c.id }) }),
                          )
                        }
                      >
                        <a
                          href={`/channels/${serverId}/${c.id}`}
                          className="channel-link"
                          aria-current={c.id === channelId ? 'page' : undefined}
                          onClick={(e) => {
                            e.preventDefault();
                            navigate(`/channels/${serverId}/${c.id}`);
                            mobile$.set('main');
                            // Voice channels connect on click, like walking into a room.
                            if (voice && server && !writeBlock(server, member, c, me)) joinRoom(voiceRoom(serverId, c.id, `${c.name} / ${server.name}`)).then((err) => err && toast(t('call.unsupported'), 'error'));
                          }}
                        >
                          <Icon size={18} className="channel-icon" aria-hidden />
                          <span className="channel-name">{c.name}</span>
                          {c.view !== 'all' ? <EyeOff size={13} className="channel-flag" aria-label={t('rs.private')} /> : null}
                          {c.locked ? <Lock size={13} className="channel-flag" aria-label={t('rs.locked')} /> : null}
                        </a>
                        {mentions ? <span className="badge">{mentions}</span> : null}
                        <span className="channel-tools">
                          <Tip label={t('sv.invite')}>
                            <button type="button" className="icon-btn icon-btn-sm" aria-label={t('sv.invite')} onClick={() => openOverlay({ kind: 'invite', serverId })}>
                              <UserPlus size={15} />
                            </button>
                          </Tip>
                          {canManage ? (
                            <Tip label={t('menu.roomSettings')}>
                              <button type="button" className="icon-btn icon-btn-sm" aria-label={t('menu.roomSettings')} onClick={() => openOverlay({ kind: 'roomSettings', serverId, channelId: c.id })}>
                                <Settings size={15} />
                              </button>
                            </Tip>
                          ) : null}
                        </span>
                        {voice ? <WatchLine serverId={serverId} channelId={c.id} /> : null}
                        {voice ? <VoiceChannelPeople basePath={`servers/${serverId}/channels/${c.id}`} /> : null}
                      </Hold>
                    );
                  })}
                </ul>
              </section>
            );
          })
        )}
        {channels && channels.length === 0 ? <p className="side-empty">{t('sv.noChannels')}</p> : null}
      </div>
    </div>
  );
}

export function orderChannels(channels: Channel[], categories: { id: string }[]) {
  const catIndex = new Map(categories.map((c, i) => [c.id, i]));
  return [...channels].sort((a, b) => {
    const ca = a.categoryId && catIndex.has(a.categoryId) ? catIndex.get(a.categoryId)! : -1;
    const cb = b.categoryId && catIndex.has(b.categoryId) ? catIndex.get(b.categoryId)! : -1;
    return ca - cb || a.position - b.position || a.name.localeCompare(b.name);
  });
}
