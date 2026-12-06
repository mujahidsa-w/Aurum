import { ArrowDown, AtSign, ChevronLeft, Crown, Lock, Hash, Megaphone, Menu as MenuIcon, MessagesSquare, Pin, Search, Timer, UserPlus, Users, Volume2, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Avatar, GroupAvatar, ServerIcon } from '../components/Avatar';
import { Button, closePopover, openMenu, openPopover, Spinner, Tip } from '../components/ui';
import { clearExpired, createThread, holdUnread, markRead, setDmTtl, TTL_CHOICES } from '../data/api';
import { useLiveDoc } from '../data/live';
import { toMessage } from '../data/models';
import {
  canSeeRoom,
  channelKey,
  displayNameIn,
  permsFor,
  writeBlock,
  roleColor,
  topRole,
  useChannels,
  useBookmarks,
  useDm,
  useMember,
  useMembers,
  useMessages,
  usePinned,
  useReadStates,
  useRelationshipMap,
  useServer,
  useServerEmojis,
  useThread,
  useThreads,
  useTyping,
  useUser,
  useUsers,
} from '../data/hooks';
import { myUid, now$, presenceOf, useMe } from '../data/session';
import { channelTarget, dmTarget, threadTarget, type Channel, type ChatTarget, type Member, type Message, type Server, type Thread, type UserProfile } from '../data/types';
import { useT, t as tr, type Key } from '../lib/i18n';
import { plainText, type MdContext } from '../lib/markdown';
import { prefs, setPref } from '../lib/prefs';
import { navigate } from '../lib/router';
import { formatDay, formatStamp, isSameDay } from '../lib/time';
import { nameColorOf, nameFxOf } from '../components/Cosmetics';
import { Composer, type ComposerHandle } from './Composer';
import { Lightbox, MessageItem, type MsgEnv } from './Message';
import { SpaceHome } from './SpaceHome';
import { formatSeconds, type CommandEnv } from './Commands';
import { ScheduledPills } from './SendLater';
import { memberMenu, ProfileCard, showProfilePopover } from './Profile';
import { useDmTitle } from './Sidebars';
import { DmCallArea, DmCallButtons, VoiceChannelStage } from './Call';
import { ForumView, ThreadsButton, ThreadTools, useMedia } from './Community';
import { toastError } from '../components/ui';
import { jump$, jumpTo, mobile$, openOverlay } from './state';

const PAGE = 50;
const GROUP_MS = 7 * 60000;

interface Person {
  uid: string;
  user: UserProfile | null | undefined;
  member?: Member;
  name: string;
}

// ---------- Channel ----------
export function ChannelView({ serverId, channelId, threadId }: { serverId: string; channelId?: string; threadId?: string }) {
  const t = useT();
  const me = myUid();
  const server = useServer(serverId);
  const myMember = useMember(serverId, me);
  const channels = useChannels(myMember ? serverId : null);
  const members = useMembers(myMember ? serverId : null);
  const users = useUsers((members ?? []).map((m) => m.uid));
  const channel = channels?.find((c) => c.id === channelId);
  const perms = permsFor(server, myMember);
  const visible = !!channel && canSeeRoom(server, myMember, channel, me);
  const threads = useThreads(myMember && channel && visible && channel.type !== 'voice' ? serverId : null, channel?.id);
  const now = now$.use();
  const wide = useMedia('(min-width: 1100px)');

  if (server === null || myMember === null) {
    return (
      <div className="main-empty">
        <p>{t('sv.notFound')}</p>
        <Button onClick={() => navigate('/channels/@me')}>{t('sv.goHome')}</Button>
      </div>
    );
  }
  if (channelId === 'home' && server && channels && members) {
    return <SpaceHome server={server} channels={channels.filter((c) => canSeeRoom(server, myMember, c, me))} members={members} users={users} />;
  }
  if (!server || !channels || !channelId || !channel) {
    if (channels && channels.length === 0 && server)
      return (
        <div className="main-empty">
          <ServerIcon name={server.name} icon={server.icon} id={server.id} size={72} />
          <p>{t('sv.noChannels')}</p>
          {perms.has('manageChannels') ? <Button onClick={() => openOverlay({ kind: 'channel', serverId, categoryId: null })}>{t('sv.createChannel')}</Button> : null}
        </div>
      );
    return <ChatSkeleton />;
  }

  const people: Person[] = (members ?? []).map((m) => {
    const u = users[`users/${m.uid}`];
    return { uid: m.uid, user: u, member: m, name: displayNameIn(u, m) };
  });
  if (!visible) {
    return (
      <div className="chat">
        <header className="chat-header">
          <button type="button" className="icon-btn mobile-only" aria-label={t('nav.openMenu')} onClick={() => mobile$.set('nav')}>
            <MenuIcon size={22} />
          </button>
          <div className="chat-heading">
            <Lock size={20} className="chat-title-icon" aria-hidden />
            <h1 className="chat-title">{t('rs.private')}</h1>
          </div>
        </header>
        <div className="main-empty">
          <Lock size={40} aria-hidden />
          <p>
            <strong>{t('block.hidden')}</strong>
          </p>
          <p>{t('block.hiddenSub')}</p>
          <Button onClick={() => navigate(`/channels/${serverId}/home`)}>{t('home.title')}</Button>
        </div>
      </div>
    );
  }
  const block = writeBlock(server, myMember, channel, me, now);
  const header = (icon: ReactNode, extra?: ReactNode) => (
    <header className="chat-header">
      <button type="button" className="icon-btn mobile-only" aria-label={t('nav.openMenu')} onClick={() => mobile$.set('nav')}>
        <MenuIcon size={22} />
      </button>
      <div className="chat-heading">
        {icon}
        <h1 className="chat-title">{channel.name}</h1>
      </div>
      {extra ? <div className="chat-tools">{extra}</div> : null}
    </header>
  );
  if (channel.type === 'voice') {
    return (
      <div className="chat is-voice">
        {header(<Volume2 size={22} className="chat-title-icon" aria-hidden />)}
        <VoiceChannelStage serverId={serverId} channelId={channel.id} title={`${channel.name} / ${server.name}`} blocked={block === 'locked' ? t('block.locked') : block === 'timeout' || block === 'send' ? t('block.send') : null} />
      </div>
    );
  }
  const thread = threadId ? (
    <ThreadView key={threadId} server={server} channel={channel} threadId={threadId} people={people} canManage={perms.has('manageMessages')} channels={channels} />
  ) : null;
  if (channel.type === 'forum') return thread ?? <ForumView server={server} channel={channel} header={header(<MessagesSquare size={22} className="chat-title-icon" aria-hidden />)} />;

  const blockText =
    block === 'announcement'
      ? t('ch.readOnly')
      : block === 'locked'
        ? t('block.locked')
        : block === 'timeout'
          ? t('block.timeout', { time: new Date(myMember?.timeoutUntil ?? 0).toLocaleString(document.documentElement.lang || 'en', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' }) })
          : block === 'send'
            ? t('block.send')
            : null;
  const target = { ...channelTarget(serverId, channel.id), slowmode: perms.has('manageMessages') ? 0 : channel.slowmode };
  const openThread = async (m: Message) => {
    const existing = threads?.find((x) => x.messageId === m.id);
    if (existing) return navigate(`/channels/${serverId}/${channel.id}/t/${existing.id}`);
    const nameOf = (uid: string) => people.find((p) => p.uid === uid)?.name ?? '…';
    const text = plainText(m.content, nameOf);
    try {
      const id = await createThread(serverId, channel.id, text.slice(0, 60) || t('th.default'), m.id, text);
      navigate(`/channels/${serverId}/${channel.id}/t/${id}`);
    } catch (e) {
      toastError(e);
    }
  };
  const main = (
    <ChatPane
      key={channel.id}
      where={`${server.name} · #${channel.name}`}
      target={target}
      server={server}
      people={people}
      channels={channels.map((c) => ({ id: c.id, name: c.name }))}
      canManage={perms.has('manageMessages')}
      canPin={perms.has('manageMessages')}
      canMentionEveryone={perms.has('manageMessages')}
      disabledReason={blockText}
      placeholder={t('msg.placeholder', { name: `#${channel.name}` })}
      commands={{ server, me, member: myMember ?? null, room: channel, target, people }}
      note={channel.slowmode && !perms.has('manageMessages') ? t('block.slow', { time: formatSeconds(channel.slowmode) }) : null}
      threads={threads}
      onThread={openThread}
      headerExtra={<ThreadsButton serverId={serverId} channelId={channel.id} threads={threads ?? []} />}
      title={
        <>
          {channel.type === 'announcement' ? <Megaphone size={22} className="chat-title-icon" aria-hidden /> : <Hash size={22} className="chat-title-icon" aria-hidden />}
          <h1 className="chat-title">{channel.name}</h1>
          {channel.locked ? (
            <span className="room-flag" title={t('block.locked')}>
              <Lock size={13} aria-hidden /> {t('rs.locked')}
            </span>
          ) : null}
          {channel.slowmode ? (
            <span className="room-flag" title={t('block.slow', { time: formatSeconds(channel.slowmode) })}>
              <Timer size={13} aria-hidden /> {formatSeconds(channel.slowmode)}
            </span>
          ) : null}
          {channel.topic ? (
            <>
              <span className="chat-topic-sep" aria-hidden />
              <p className="chat-topic" dir="auto" title={channel.topic}>
                {channel.topic}
              </p>
            </>
          ) : null}
        </>
      }
      welcome={
        <div className="chat-welcome">
          <span className="chat-welcome-icon">{channel.type === 'announcement' ? <Megaphone size={36} /> : <Hash size={40} />}</span>
          <h2>{t('ch.welcome', { name: channel.name })}</h2>
          <p>{channel.topic || t('ch.welcomeSub', { name: channel.name })}</p>
          {server.ownerId === me && server.memberCount <= 1 ? <ServerChecklist server={server} /> : null}
        </div>
      }
      side={(search) => (search ? null : <MemberList server={server} people={people} myMember={myMember ?? null} />)}
      hasSide={!thread}
    />
  );
  if (!thread) return main;
  // A thread opens beside its channel on wide screens, and on its own on phones.
  return wide ? (
    <div className="split-view">
      {main}
      <div className="split-thread">{thread}</div>
    </div>
  ) : (
    thread
  );
}

/** A thread or forum post: its own conversation. */
function ThreadView({
  server,
  channel,
  threadId,
  people,
  canManage,
  channels,
}: {
  server: Server;
  channel: Channel;
  threadId: string;
  people: Person[];
  canManage: boolean;
  channels: Channel[];
}) {
  const t = useT();
  const thread = useThread(server.id, threadId);
  const starter = useLiveDoc(thread?.messageId ? `servers/${server.id}/channels/${channel.id}/messages/${thread.messageId}` : null, toMessage);
  const close = () => navigate(`/channels/${server.id}/${channel.id}`);
  if (thread === null)
    return (
      <div className="main-empty">
        <p>{t('th.gone')}</p>
        <Button onClick={close}>{t('th.back')}</Button>
      </div>
    );
  if (!thread) return <ChatSkeleton />;
  const nameOf = (uid: string) => people.find((p) => p.uid === uid)?.name ?? '…';
  return (
    <ChatPane
      key={threadId}
      where={`${server.name} · ${thread.name}`}
      target={threadTarget(server.id, threadId, channel.id)}
      server={server}
      people={people}
      channels={channels.map((c) => ({ id: c.id, name: c.name }))}
      canManage={canManage}
      canPin={canManage}
      canMentionEveryone={false}
      disabledReason={thread.archived ? t('th.archivedNote') : null}
      placeholder={t('msg.placeholder', { name: thread.name })}
      isThread
      title={
        <>
          <MessagesSquare size={20} className="chat-title-icon" aria-hidden />
          <h1 className="chat-title">{thread.name}</h1>
          <span className="chat-topic-sep" aria-hidden />
          <p className="chat-topic">#{channel.name}</p>
        </>
      }
      headerExtra={<ThreadTools serverId={server.id} thread={thread} canManage={canManage} onClose={close} />}
      welcome={
        <div className="chat-welcome thread-welcome">
          <span className="chat-welcome-icon">
            <MessagesSquare size={34} />
          </span>
          <h2 dir="auto">{thread.name}</h2>
          {starter ? (
            <blockquote className="thread-starter">
              <strong>{nameOf(starter.authorId)}</strong>
              <span dir="auto">{plainText(starter.content, nameOf) || '📎'}</span>
            </blockquote>
          ) : (
            <p>{thread.forum ? t('th.postStart') : t('th.start')}</p>
          )}
        </div>
      }
      side={() => null}
      hasSide={false}
    />
  );
}

function ServerChecklist({ server }: { server: Server }) {
  const t = useT();
  const steps = [
    { label: t('sv.step.invite'), done: server.memberCount > 1, run: () => openOverlay({ kind: 'invite', serverId: server.id }) },
    { label: t('sv.step.icon'), done: !!server.icon, run: () => openOverlay({ kind: 'serverSettings', serverId: server.id }) },
    { label: t('sv.step.channel'), done: false, run: () => openOverlay({ kind: 'channel', serverId: server.id, categoryId: null }) },
  ];
  return (
    <ul className="checklist">
      {steps.map((s) => (
        <li key={s.label}>
          <button type="button" className={s.done ? 'checklist-item is-done' : 'checklist-item'} onClick={s.run}>
            <span className="checklist-mark" aria-hidden />
            {s.label}
          </button>
        </li>
      ))}
    </ul>
  );
}

// ---------- DM ----------
export function DmView({ dmId }: { dmId: string }) {
  const t = useT();
  const me = useMe();
  const dm = useDm(dmId);
  const { name, other, others } = useDmTitle(dm);
  const users = useUsers(dm?.members ?? []);
  const rels = useRelationshipMap();
  const ttl = dm?.ttl ?? 0;
  const target = useMemo(() => ({ ...dmTarget(dmId), ttl }), [dmId, ttl]);
  if (dm === null) {
    return (
      <div className="main-empty">
        <p>{t('err.notFound')}</p>
        <Button onClick={() => navigate('/channels/@me')}>{t('sv.goHome')}</Button>
      </div>
    );
  }
  if (!dm || !me) return <ChatSkeleton />;
  const people: Person[] = dm.members.map((uid) => {
    const u = users[`users/${uid}`];
    return { uid, user: u, name: u?.displayName ?? '…' };
  });
  const blocked = dm.type === 'dm' && rels.get(others[0]) === 'blocked';
  return (
    <ChatPane
      key={dmId}
      where={name}
      target={target}
      server={null}
      people={people}
      channels={[]}
      canManage={false}
      canPin
      canMentionEveryone={false}
      disabledReason={blocked ? t('dm.blocked') : null}
      placeholder={ttl ? t('ttl.placeholder', { time: t(`ttl.${ttl}` as Key) }) : t('msg.placeholder', { name: dm.type === 'dm' ? `@${other?.displayName ?? ''}` : name })}
      title={
        <>
          {dm.type === 'dm' ? (
            <button type="button" className="chat-who-avatar" aria-label={t('pf.viewProfile')} onClick={(e) => showProfilePopover(e.currentTarget, others[0], null, 'right')}>
              <Avatar user={other} size={26} status />
            </button>
          ) : (
            <GroupAvatar ids={dm.members} icon={dm.icon} name={name} size={26} />
          )}
          <h1 className="chat-title">
            {dm.type === 'dm' ? (
              <button type="button" className="chat-who" onClick={(e) => showProfilePopover(e.currentTarget, others[0], null, 'right')}>
                {name}
              </button>
            ) : (
              name
            )}
          </h1>
          {ttl ? (
            <span className="ttl-pill" title={t('ttl.on', { time: t(`ttl.${ttl}` as Key) })}>
              <Timer size={13} aria-hidden />
              {t(`ttl.${ttl}` as Key)}
            </span>
          ) : null}
          {dm.type === 'dm' ? <DmPresence user={other} /> : null}
        </>
      }
      headerExtra={
        <>
          {!blocked ? <DmCallButtons dm={dm} title={name} /> : null}
          {!blocked ? (
            <Tip label={t('ttl.title')}>
              <button
                type="button"
                className={['icon-btn', ttl && 'is-active'].filter(Boolean).join(' ')}
                aria-label={t('ttl.title')}
                onClick={(e) =>
                  openMenu(
                    e.currentTarget.getBoundingClientRect(),
                    [
                      { label: t('ttl.title'), disabled: true, hint: t('ttl.hint') },
                      { separator: true },
                      ...TTL_CHOICES.map((x) => ({
                        label: t(`ttl.${x}` as Key),
                        checked: x === ttl,
                        onSelect: () => {
                          if (x !== ttl) setDmTtl(dmId, x).catch(toastError);
                        },
                      })),
                    ],
                    'end',
                  )
                }
              >
                <Timer size={20} />
              </button>
            </Tip>
          ) : null}
          {dm.type === 'group' ? (
            <Tip label={t('dm.newGroup')}>
              <button type="button" className="icon-btn" aria-label={t('dm.newGroup')} onClick={() => openOverlay({ kind: 'newDm', addTo: dmId })}>
                <UserPlus size={20} />
              </button>
            </Tip>
          ) : null}
        </>
      }
      top={<DmCallArea dm={dm} title={name} />}
      welcome={
        <div className="chat-welcome">
          {dm.type === 'dm' ? <Avatar user={other} size={80} /> : <GroupAvatar ids={dm.members} icon={dm.icon} name={name} size={80} />}
          <h2>{name}</h2>
          {dm.type === 'dm' && other ? <p className="chat-welcome-user">{other.username}</p> : null}
          <p>{dm.type === 'dm' ? t('dm.start', { name }) : t('dm.groupStart', { name })}</p>
        </div>
      }
      side={(search) =>
        search ? null : dm.type === 'dm' ? (
          <div className="side-profile">
            <ProfileCard userId={others[0]} inDm />
          </div>
        ) : (
          <MemberList server={null} people={people} myMember={null} ownerId={dm.ownerId} />
        )
      }
      hasSide
    />
  );
}

/** Under a DM's name: their custom status, or whether they are online. */
function DmPresence({ user }: { user: UserProfile | null | undefined }) {
  const t = useT();
  const now = now$.use();
  const p = presenceOf(user, now);
  if (!user) return null;
  return (
    <p className={`chat-topic chat-presence is-${p}`} dir="auto">
      {user.customStatus || t(`status.${p}` as Key)}
    </p>
  );
}

function ChatSkeleton() {
  return (
    <div className="chat">
      <header className="chat-header">
        <span className="skel-line" style={{ width: 160 }} />
      </header>
      <div className="chat-body">
        <div className="messages is-skeleton">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="msg-skel">
              <span className="skel-avatar" />
              <span className="skel-lines">
                <span className="skel-line" style={{ width: `${20 + ((i * 13) % 20)}%` }} />
                <span className="skel-line" style={{ width: `${40 + ((i * 29) % 45)}%` }} />
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------- Shared pane ----------
interface PaneProps {
  where: string;
  target: ChatTarget;
  server: Server | null;
  people: Person[];
  channels: { id: string; name: string }[];
  canManage: boolean;
  canPin: boolean;
  canMentionEveryone: boolean;
  disabledReason: string | null;
  placeholder: string;
  title: ReactNode;
  headerExtra?: ReactNode;
  /** Above the messages: a call, for example. */
  top?: ReactNode;
  /** Moderation commands in this room. */
  commands?: CommandEnv | null;
  /** A line under the composer (slowmode). */
  note?: string | null;
  /** Threads started in this channel, and starting one from a message. */
  threads?: Thread[];
  onThread?: (m: Message) => void;
  isThread?: boolean;
  welcome: ReactNode;
  side: (search: string) => ReactNode;
  hasSide: boolean;
}

function ChatPane(props: PaneProps) {
  const t = useT();
  const { target, server } = props;
  const me = myUid();
  const [count, setCount] = useState(PAGE);
  const [search, setSearch] = useState('');
  const messages = useMessages(target, search ? Math.max(count, 300) : count);
  const reads = useReadStates();
  const showMembers = prefs.use((p) => p.showMembers);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const scroller = useRef<HTMLDivElement>(null);
  const composer = useRef<ComposerHandle>(null);
  const stick = useRef(true);
  const restore = useRef<{ height: number; top: number } | null>(null);
  const loadingOlder = useRef(false);
  const openedAt = useRef(Date.now());

  // Users we need to name: members plus anyone who appears in the messages.
  const extraIds = useMemo(() => {
    const known = new Set(props.people.map((p) => p.uid));
    const ids = new Set<string>();
    for (const m of messages ?? []) {
      if (!known.has(m.authorId)) ids.add(m.authorId);
      for (const u of m.mentions) if (!known.has(u)) ids.add(u);
      if (m.replyTo && !known.has(m.replyTo.authorId)) ids.add(m.replyTo.authorId);
    }
    return [...ids];
  }, [messages, props.people]);
  const extraUsers = useUsers(extraIds);
  const byId = useMemo(() => new Map(props.people.map((p) => [p.uid, p])), [props.people]);
  const byUsername = useMemo(() => new Map(props.people.filter((p) => p.user).map((p) => [p.user!.username, p.uid])), [props.people]);
  const channelByName = useMemo(() => new Map(props.channels.map((c) => [c.name.toLowerCase(), c.id])), [props.channels]);

  const userOf = useCallback((uid: string) => byId.get(uid)?.user ?? extraUsers[`users/${uid}`], [byId, extraUsers]);
  const memberOf = useCallback((uid: string) => byId.get(uid)?.member, [byId]);
  const nameOf = useCallback((uid: string) => byId.get(uid)?.name ?? extraUsers[`users/${uid}`]?.displayName ?? '…', [byId, extraUsers]);
  const colorOf = useCallback((uid: string) => roleColor(server, byId.get(uid)?.member) ?? nameColorOf(byId.get(uid)?.user ?? extraUsers[`users/${uid}`]), [server, byId, extraUsers]);

  const resolveOutgoing = useCallback(
    (text: string) => {
      const mentions = new Set<string>();
      let content = text.replace(/(^|[^\w<])@([a-z0-9_.]{2,32})/g, (m, pre, name) => {
        const uid = byUsername.get(name.replace(/\.$/, ''));
        if (!uid) return m;
        mentions.add(uid);
        return `${pre}<@${uid}>${name.endsWith('.') ? '.' : ''}`;
      });
      content = content.replace(/(^|\s)#([\p{L}\p{N}_-]{1,100})/gu, (m, pre, name) => {
        const cid = channelByName.get(name.toLowerCase());
        return cid ? `${pre}<#${cid}>` : m;
      });
      const everyone = props.canMentionEveryone && /(^|\s)@(everyone|here)\b/.test(content);
      return { content, mentions: [...mentions], everyone };
    },
    [byUsername, channelByName, props.canMentionEveryone],
  );

  const onJump = useCallback(
    (id: string) => {
      const el = scroller.current?.querySelector(`[data-mid="${id}"]`);
      if (el) {
        stick.current = false;
        el.scrollIntoView({ block: 'center', behavior: prefs.get().reduceMotion ? 'auto' : 'smooth' });
        setHighlight(id);
        setTimeout(() => setHighlight((h) => (h === id ? null : h)), 2200);
      } else if (count < 400) {
        setCount((c) => c + 150);
        setTimeout(() => jumpTo(id), 600);
      }
    },
    [count],
  );

  const jump = jump$.use();
  useEffect(() => {
    if (jump) onJump(jump.messageId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump]);

  // ?m=<id> deep links
  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get('m');
    if (m && messages?.length) {
      setTimeout(() => jumpTo(m), 200);
      window.history.replaceState(null, '', window.location.pathname);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!messages?.length]);

  const threadByMsg = useMemo(() => new Map((props.threads ?? []).filter((x) => x.messageId).map((x) => [x.messageId!, x])), [props.threads]);
  const threadOf = useCallback((mid: string) => threadByMsg.get(mid), [threadByMsg]);
  const emojiList = useServerEmojis(server?.id ?? null);
  const emojis = useMemo(() => emojiList ?? [], [emojiList]);
  const emojiById = useMemo(() => new Map(emojis.map((e) => [e.id, e.data])), [emojis]);
  const md: MdContext = useMemo(
    () => ({
      emoji: (id: string) => emojiById.get(id),
      userName: nameOf,
      channelName: (cid) => props.channels.find((c) => c.id === cid)?.name,
      onUser: (uid, e) => showProfilePopover(e.currentTarget, uid, server?.id ?? null, 'right'),
      onChannel: (cid) => server && navigate(`/channels/${server.id}/${cid}`),
      me,
      everyoneLabel: 'everyone',
      spoilerLabel: tr('msg.spoiler'),
    }),
    [nameOf, props.channels, server, me, emojiById],
  );

  const bookmarkList = useBookmarks();
  const bookmarks = useMemo(() => new Set((bookmarkList ?? []).map((b) => b.id)), [bookmarkList]);
  // Leaving the conversation ends a "mark unread" hold.
  useEffect(() => () => void holdUnread.delete(channelKey(target)), [target]);

  const env: MsgEnv = useMemo(
    () => ({
      where: props.where,
      bookmarks,
      target,
      me,
      canManage: props.canManage,
      canPin: props.canPin,
      md,
      userOf,
      memberOf,
      nameOf,
      colorOf,
      onReply: (m) => {
        setReplyTo(m);
        composer.current?.focus();
      },
      onJump,
      serverId: server?.id ?? null,
      resolveOutgoing,
      emojis,
      threadOf,
      onThread: props.onThread,
    }),
    [target, me, props.canManage, props.canPin, md, userOf, memberOf, nameOf, colorOf, onJump, server?.id, resolveOutgoing, bookmarks, props.where, emojis, threadOf, props.onThread],
  );

  // Unread marker: the read position when the conversation was opened.
  const readKey = channelKey(target);
  const [unreadSince, setUnreadSince] = useState<number | null>(null);
  useEffect(() => {
    if (unreadSince === null && reads !== undefined) setUnreadSince(reads?.[readKey] ?? 0);
  }, [reads, readKey, unreadSince]);

  const lastMsg = messages?.[messages.length - 1];
  useEffect(() => {
    if (!messages) return;
    const mark = () => {
      if (stick.current && document.visibilityState === 'visible') markRead(target, Math.max(Date.now(), (lastMsg?.createdAt ?? 0) + 1));
    };
    mark();
    window.addEventListener('focus', mark);
    document.addEventListener('visibilitychange', mark);
    return () => {
      window.removeEventListener('focus', mark);
      document.removeEventListener('visibilitychange', mark);
    };
  }, [lastMsg?.id, lastMsg?.createdAt, target, messages, atBottom]);

  // Scroll management.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !messages) return;
    if (restore.current) {
      el.scrollTop = restore.current.top + (el.scrollHeight - restore.current.height);
      restore.current = null;
      loadingOlder.current = false;
    } else if (stick.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(el);
    const inner = el.firstElementChild;
    if (inner) ro.observe(inner);
    return () => ro.disconnect();
  }, [!!messages]);

  const hasMore = !!messages && messages.length >= (search ? Math.max(count, 300) : count);
  const onScroll = () => {
    const el = scroller.current!;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    stick.current = bottom;
    if (bottom !== atBottom) setAtBottom(bottom);
    if (el.scrollTop < 300 && hasMore && !loadingOlder.current) {
      loadingOlder.current = true;
      restore.current = { height: el.scrollHeight, top: el.scrollTop };
      setCount((c) => c + PAGE);
    }
  };

  const toBottom = () => {
    const el = scroller.current;
    if (!el) return;
    stick.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior: prefs.get().reduceMotion ? 'auto' : 'smooth' });
    markRead(target);
  };

  const editLast = () => {
    const mine = [...(messages ?? [])].reverse().find((m) => m.authorId === me && m.kind === 'default');
    if (mine) setEditing(mine.id);
  };

  // Disappearing messages: gone once their time is up.
  const now = now$.use();
  const expired = useMemo(() => (messages ?? []).filter((m) => m.ttl && m.createdAt + m.ttl * 1000 <= now), [messages, now]);
  useEffect(() => {
    if (expired.length) clearExpired(target, expired);
  }, [expired, target]);
  const shown = useMemo(() => {
    const live = expired.length ? messages?.filter((m) => !expired.includes(m)) : messages;
    if (!live || !search) return live;
    const q = search.toLowerCase();
    return live.filter((m) => plainText(m.content, nameOf).toLowerCase().includes(q));
  }, [messages, search, nameOf, expired]);

  // Build the list with day dividers and the "new" marker.
  const rows: ReactNode[] = [];
  let prev: Message | null = null;
  let markerPlaced = false;
  for (const m of shown ?? []) {
    if (!prev || !isSameDay(prev.createdAt, m.createdAt)) {
      rows.push(
        <div key={`d${m.id}`} className="day-divider" role="separator">
          <span>{formatDay(m.createdAt)}</span>
        </div>,
      );
      prev = null;
    }
    if (!search && !markerPlaced && unreadSince && m.createdAt > unreadSince && m.authorId !== me && m.kind === 'default') {
      markerPlaced = true;
      rows.push(
        <div key={`n${m.id}`} className="new-divider" role="separator" aria-label={t('msg.new')}>
          <span>{t('msg.new')}</span>
        </div>,
      );
      prev = null;
    }
    const grouped = !!prev && prev.authorId === m.authorId && prev.kind === 'default' && m.kind === 'default' && m.createdAt - prev.createdAt < GROUP_MS;
    rows.push(
      <MessageItem
        key={m.id}
        msg={m}
        grouped={grouped}
        env={env}
        highlight={highlight === m.id}
        editing={editing === m.id}
        setEditing={setEditing}
        onImage={setLightbox}
        fresh={m.createdAt > openedAt.current}
      />,
    );
    prev = m;
  }

  const sideOpen = props.hasSide && (showMembers || !!search);
  const mobilePane = mobile$.use();

  return (
    <div
      className={['chat', sideOpen && 'has-side', props.isThread && 'is-thread', target.kind === 'dm' && props.people.length <= 2 && 'is-pair'].filter(Boolean).join(' ')}
      onDragEnter={(e) => {
        if (e.dataTransfer.types.includes('Files') && !props.disabledReason) setDragging(true);
      }}
    >
      <header className={['chat-header', target.kind === 'dm' && 'is-dm'].filter(Boolean).join(' ')}>
        <button
          type="button"
          className="icon-btn mobile-only chat-back"
          aria-label={t('c.back')}
          onClick={() => (target.kind === 'dm' ? navigate('/channels/@me/messages') : mobile$.set('nav'))}
        >
          <ChevronLeft size={24} className="flip-rtl" />
        </button>
        <div className="chat-heading">{props.title}</div>
        <div className="chat-tools">
          {props.headerExtra}
          {!props.isThread ? <PinsButton target={target} env={env} /> : null}
          {props.hasSide ? (
            <Tip label={t('nav.members')}>
              <button
                type="button"
                className={['icon-btn members-btn', showMembers && 'is-active'].filter(Boolean).join(' ')}
                aria-label={t('nav.members')}
                aria-pressed={showMembers}
                onClick={() => {
                  if (window.matchMedia('(max-width: 1100px)').matches) mobile$.set(mobilePane === 'members' ? 'main' : 'members');
                  else setPref('showMembers', !showMembers);
                }}
              >
                <Users size={20} />
              </button>
            </Tip>
          ) : null}
          {!props.isThread ? (
            <>
          <label className="chat-search">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('msg.searchPlaceholder')} aria-label={t('msg.searchPlaceholder')} onKeyDown={(e) => e.key === 'Escape' && setSearch('')} />
            {search ? (
              <button type="button" className="chat-search-x" aria-label={t('c.reset')} onClick={() => setSearch('')}>
                <X size={14} />
              </button>
            ) : (
              <Search size={15} aria-hidden />
            )}
          </label>
          <Tip label={t('nav.inbox')}>
            <button type="button" className="icon-btn inbox-btn" aria-label={t('nav.inbox')} onClick={() => navigate('/channels/@me/mentions')}>
              <AtSign size={20} />
            </button>
          </Tip>
            </>
          ) : null}
        </div>
      </header>
      {props.top}
      <div className="chat-body">
        <section className="chat-main">
          <div className="messages" ref={scroller} onScroll={onScroll} role="log" aria-live="polite" aria-relevant="additions">
            <div className="messages-inner">
              {messages === undefined ? (
                <div className="messages-loading">
                  <Spinner />
                </div>
              ) : search ? (
                <p className="search-summary">{shown?.length ? t('msg.searchResults', { n: shown.length }) : t('msg.searchEmpty')}</p>
              ) : hasMore ? (
                <div className="messages-loading">
                  <Spinner size={18} />
                  <span>{t('msg.loadingOlder')}</span>
                </div>
              ) : (
                props.welcome
              )}
              {target.ttl ? (
                <p className="info-pill">
                  <Timer size={13} aria-hidden /> {t('ttl.on', { time: t(`ttl.${target.ttl}` as Key) })}
                </p>
              ) : null}
              {rows}
              {!search ? <ScheduledPills target={target} /> : null}
            </div>
          </div>
          {!atBottom && !search ? (
            <button type="button" className="jump-present" onClick={toBottom}>
              {t('msg.jump')} <ArrowDown size={14} aria-hidden />
            </button>
          ) : null}
          <Composer
            key={target.basePath}
            ref={composer}
            target={target}
            placeholder={props.placeholder}
            disabledReason={props.disabledReason}
            people={props.people}
            channels={props.channels}
            canMentionEveryone={props.canMentionEveryone}
            replyTo={replyTo}
            onCancelReply={() => setReplyTo(null)}
            onEditLast={editLast}
            nameOf={nameOf}
            resolveOutgoing={resolveOutgoing}
            customEmoji={emojis}
            customLabel={server?.name}
            commands={props.commands}
            note={props.note}
          />
          <TypingLine target={target} nameOf={nameOf} />
          {dragging ? (
            <div
              className="drop-zone"
              onDragOver={(e) => e.preventDefault()}
              onDragLeave={(e) => {
                if (e.currentTarget === e.target) setDragging(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                composer.current?.addFiles(Array.from(e.dataTransfer.files));
              }}
            >
              <div className="drop-card">
                <strong>{t('msg.dropTitle')}</strong>
                <span>{t('msg.dropSub')}</span>
              </div>
            </div>
          ) : null}
        </section>
        {props.hasSide ? (
          <aside className={['chat-side', sideOpen && 'is-open', mobilePane === 'members' && 'is-mobile-open'].filter(Boolean).join(' ')} aria-label={t('nav.members')}>
            {search ? <SearchResults messages={shown ?? []} env={env} /> : props.side(search)}
          </aside>
        ) : null}
      </div>
      <Lightbox src={lightbox} onClose={() => setLightbox(null)} />
    </div>
  );
}

function SearchResults({ messages, env }: { messages: Message[]; env: MsgEnv }) {
  const t = useT();
  return (
    <div className="search-results">
      <h2 className="side-title">{t('msg.searchResults', { n: messages.length })}</h2>
      {[...messages].reverse().map((m) => (
        <button key={m.id} type="button" className="search-hit" onClick={() => env.onJump(m.id)}>
          <span className="search-hit-head">
            <Avatar user={env.userOf(m.authorId)} size={20} />
            <strong>{env.nameOf(m.authorId)}</strong>
            <time>{formatStamp(m.createdAt, t('c.today'), t('c.yesterday'))}</time>
          </span>
          <span className="search-hit-text" dir="auto">
            {plainText(m.content, env.nameOf)}
          </span>
        </button>
      ))}
    </div>
  );
}

function PinsButton({ target, env }: { target: ChatTarget; env: MsgEnv }) {
  const t = useT();
  return (
    <Tip label={t('nav.pins')}>
      <button type="button" className="icon-btn pins-btn" aria-label={t('nav.pins')} onClick={(e) => openPopover(e.currentTarget, <PinsPanel target={target} env={env} />, 'bottom', 'end')}>
        <Pin size={20} />
      </button>
    </Tip>
  );
}

function PinsPanel({ target, env }: { target: ChatTarget; env: MsgEnv }) {
  const t = useT();
  const pins = usePinned(target, true);
  return (
    <div className="pins-panel">
      <h2 className="pins-title">{t('nav.pins')}</h2>
      {pins === undefined ? (
        <Spinner />
      ) : pins.length === 0 ? (
        <p className="pins-empty">{t('msg.noPins')}</p>
      ) : (
        <ul className="pins-list">
          {[...pins]
            .sort((a, b) => b.createdAt - a.createdAt)
            .map((m) => (
              <li key={m.id} className="pin-item">
                <div className="pin-head">
                  <Avatar user={env.userOf(m.authorId)} size={24} />
                  <strong style={env.colorOf(m.authorId) ? { color: env.colorOf(m.authorId) } : undefined}>{env.nameOf(m.authorId)}</strong>
                  <time>{formatStamp(m.createdAt, t('c.today'), t('c.yesterday'))}</time>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm pin-jump"
                    onClick={() => {
                      closePopover();
                      env.onJump(m.id);
                    }}
                  >
                    {t('msg.jumpTo')}
                  </button>
                </div>
                <p className="pin-text" dir="auto">
                  {plainText(m.content, env.nameOf) || '📎'}
                </p>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}

function TypingLine({ target, nameOf }: { target: ChatTarget; nameOf: (uid: string) => string }) {
  const t = useT();
  const typing = useTyping(target);
  const now = now$.use();
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 2000);
    return () => clearInterval(id);
  }, []);
  const me = myUid();
  const active = (typing ?? []).filter((x) => x.id !== me && Date.now() - x.at < 8000);
  void now;
  let text = '';
  if (active.length === 1) text = t('msg.typing.one', { a: nameOf(active[0].id) });
  else if (active.length === 2) text = t('msg.typing.two', { a: nameOf(active[0].id), b: nameOf(active[1].id) });
  else if (active.length > 2) text = t('msg.typing.many');
  return (
    <div className="typing" aria-live="polite">
      {text ? (
        <>
          <span className="typing-dots" aria-hidden>
            <i />
            <i />
            <i />
          </span>
          <span>{text}</span>
        </>
      ) : null}
    </div>
  );
}

// ---------- Member list ----------
function MemberList({ server, people, myMember, ownerId }: { server: Server | null; people: Person[]; myMember: Member | null; ownerId?: string }) {
  const t = useT();
  const now = now$.use();
  const [tab, setTab] = useState<'all' | 'online' | 'roles'>('all');
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const online: Person[] = [];
    const offline: Person[] = [];
    const hoisted = new Map<string, Person[]>();
    const needle = q.trim().toLowerCase();
    for (const p of people) {
      if (needle && !p.name.toLowerCase().includes(needle) && !(p.user?.username ?? '').includes(needle)) continue;
      const pres = presenceOf(p.user, now);
      if (pres === 'offline') {
        offline.push(p);
        continue;
      }
      const top = server ? topRole(server, p.member ?? null, true) : null;
      if (top) {
        if (!hoisted.has(top.id)) hoisted.set(top.id, []);
        hoisted.get(top.id)!.push(p);
      } else online.push(p);
    }
    const sortByName = (a: Person, b: Person) => a.name.localeCompare(b.name);
    const out: { key: string; label: string; list: Person[]; dim?: boolean }[] = [];
    if (server) {
      for (const [rid, list] of [...hoisted.entries()].sort(([a], [b]) => (server.roles[b]?.position ?? 0) - (server.roles[a]?.position ?? 0))) {
        out.push({ key: rid, label: `${server.roles[rid]?.name ?? ''} — ${list.length}`, list: list.sort(sortByName) });
      }
    }
    if (tab === 'roles') return out;
    if (online.length) out.push({ key: 'online', label: `${t('sv.online')} — ${online.length}`, list: online.sort(sortByName) });
    if (offline.length && tab === 'all') out.push({ key: 'offline', label: `${t('sv.offline')} — ${offline.length}`, list: offline.sort(sortByName), dim: true });
    return out;
  }, [people, server, now, t, tab, q]);

  return (
    <div className="members">
      {server ? (
        <div className="members-tools">
          <label className="search-field">
            <Search size={15} aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('mb.search')} aria-label={t('mb.search')} />
          </label>
          <div className="seg-tabs is-small" role="tablist">
            {(['all', 'online', 'roles'] as const).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k)}>
                {t(`mb.${k}` as 'mb.all')}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {!groups.length ? <p className="members-empty">{tab === 'roles' && !q ? t('mb.noRoles') : t('mb.none')}</p> : null}
      {groups.map((g) => (
        <section key={g.key} className="member-group">
          <h3 className="member-group-title">{g.label}</h3>
          <ul>
            {g.list.map((p) => (
              <MemberRow key={p.uid} p={p} server={server} myMember={myMember} dim={g.dim} owner={(server?.ownerId ?? ownerId) === p.uid} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function MemberRow({ p, server, myMember, dim, owner }: { p: Person; server: Server | null; myMember: Member | null; dim?: boolean; owner: boolean }) {
  const t = useT();
  const color = roleColor(server, p.member) ?? nameColorOf(p.user);
  return (
    <li className={dim ? 'member is-offline' : 'member'}>
      <button
        type="button"
        className="member-btn"
        onClick={(e) => showProfilePopover(e.currentTarget, p.uid, server?.id ?? null, 'left')}
        onContextMenu={(e) => {
          if (server && p.member) memberMenu(e, { server, member: p.member, user: p.user, myMember });
          else e.preventDefault();
        }}
      >
        <Avatar user={p.user} size={32} status fallbackId={p.uid} />
        <span className="member-text">
          <span className={['member-name', nameFxOf(p.user)].filter(Boolean).join(' ')} style={color ? ({ color } as CSSProperties) : undefined}>
            {p.name}
            {owner ? <Crown size={13} className="owner-crown" aria-label={t('ss.owner')} /> : null}
          </span>
          {p.user?.customStatus ? <span className="member-sub">{p.user.customStatus}</span> : null}
        </span>
      </button>
    </li>
  );
}

export { useUser };
