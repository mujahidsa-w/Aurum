// A space's front page: its cover, what is live, the latest announcement, events
// and the most active posts, instead of dropping straight into the first room.
import { collection, limit, query, where } from 'firebase/firestore';
import { CalendarDays, Hash, Megaphone, Menu as MenuIcon, MessagesSquare, Radio, Settings, Star, UserPlus, Volume2 } from 'lucide-react';
import { useMemo, useState, type CSSProperties } from 'react';
import { Avatar, hueFor, ServerIcon } from '../components/Avatar';
import { Button, toast, toastError } from '../components/ui';
import { setInterested } from '../data/api';
import { useLiveQuery } from '../data/live';
import { toThread } from '../data/models';
import { isUnread, permsFor, useEvents, useMessages, useReadStates, useUsers } from '../data/hooks';
import { myUid, now$, presenceOf } from '../data/session';
import { channelTarget, type Channel, type Member, type Server, type ServerEvent, type UserProfile } from '../data/types';
import { joinRoom, voiceRoom } from '../lib/call';
import { useT } from '../lib/i18n';
import { plainText } from '../lib/markdown';
import { navigate } from '../lib/router';
import { formatStamp } from '../lib/time';
import { db } from '../firebase';
import { useRoomPeers } from './Call';
import { mobile$, openOverlay } from './state';
import { MomentsStrip } from './Moments';

export function SpaceHome({ server, channels, members, users }: { server: Server; channels: Channel[]; members: Member[]; users: Record<string, UserProfile | null | undefined> }) {
  const t = useT();
  const me = myUid();
  const now = now$.use();
  const myMember = members.find((m) => m.uid === me) ?? null;
  const perms = permsFor(server, myMember);
  const online = members.filter((m) => presenceOf(users[`users/${m.uid}`], now) !== 'offline').length;
  const voice = channels.filter((c) => c.type === 'voice');
  const announce = channels.find((c) => c.type === 'announcement');
  const reads = useReadStates();
  const rooms = channels.filter((c) => c.type === 'text' || c.type === 'announcement' || c.type === 'forum');
  const go = (cid: string) => navigate(`/channels/${server.id}/${cid}`);
  const [tab, setTab] = useState<'posts' | 'rooms' | 'events' | 'members'>('posts');

  return (
    <div className="space-home">
      <header className="chat-header space-home-bar">
        <button type="button" className="icon-btn mobile-only" aria-label={t('nav.openMenu')} onClick={() => mobile$.set('nav')}>
          <MenuIcon size={22} />
        </button>
        <div className="chat-heading">
          <Star size={20} className="chat-title-icon" aria-hidden />
          <h1 className="chat-title">{t('home.title')}</h1>
        </div>
      </header>
      <div className="space-home-scroll">
        <section className="space-hero" style={{ '--hue': hueFor(server.id) } as CSSProperties}>
          <div className="space-hero-art" aria-hidden>
            <i />
            <i />
            <i />
          </div>
          <div className="space-hero-body">
            <ServerIcon name={server.name} icon={server.icon} id={server.id} size={84} />
            <div className="space-hero-text">
              <h2>{server.name}</h2>
              {server.description || server.welcome?.description ? <p dir="auto">{server.description || server.welcome?.description}</p> : null}
              <p className="space-hero-meta">
                <span>{(server.memberCount === 1 ? t('rail.member1') : t('rail.members', { n: server.memberCount }))}</span>
                <span className="space-online">
                  <i aria-hidden /> {t('home.online', { n: online })}
                </span>
              </p>
            </div>
            <div className="space-hero-actions">
              <Button size="sm" onClick={() => openOverlay({ kind: 'invite', serverId: server.id })}>
                <UserPlus size={16} aria-hidden /> {t('sv.invite')}
              </Button>
              {perms.has('manageServer') || server.ownerId === me ? (
                <Button size="sm" variant="secondary" onClick={() => openOverlay({ kind: 'serverSettings', serverId: server.id })}>
                  <Settings size={16} aria-hidden /> {t('sv.settings')}
                </Button>
              ) : null}
            </div>
          </div>
        </section>

        <div className="cm-tabs" role="tablist">
          {(['posts', 'rooms', 'events', 'members'] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k)}>
              {t(`cm.${k}` as 'cm.posts')}
              {k === 'members' ? <span>{server.memberCount}</span> : null}
            </button>
          ))}
        </div>
        {tab === 'posts' ? (
          <div className="cm-pane">
            <MomentsStrip space={server.id} />
            {voice.map((c) => (
              <LiveRoom key={c.id} server={server} channel={c} />
            ))}
            {announce ? <Announcement server={server} channel={announce} /> : null}
            <TopPosts server={server} channels={channels} />
          </div>
        ) : tab === 'rooms' ? (
          <div className="cm-pane">
            <ul className="cm-rooms">
              {rooms.map((c) => {
                const Icon = c.type === 'announcement' ? Megaphone : c.type === 'forum' ? MessagesSquare : Hash;
                const unread = isUnread(c, server.id, reads, me);
                return (
                  <li key={c.id}>
                    <button type="button" className={unread ? 'cm-room is-unread' : 'cm-room'} onClick={() => go(c.id)}>
                      <span className="cm-room-icon">
                        <Icon size={20} aria-hidden />
                      </span>
                      <span className="cm-room-text">
                        <strong>{c.name}</strong>
                        {c.topic ? <small dir="auto">{c.topic}</small> : null}
                      </span>
                      {unread ? <span className="home-room-dot" aria-label={t('rail.new')} /> : null}
                    </button>
                  </li>
                );
              })}
              {voice.map((c) => (
                <li key={c.id}>
                  <button type="button" className="cm-room" onClick={() => go(c.id)}>
                    <span className="cm-room-icon is-voice">
                      <Volume2 size={20} aria-hidden />
                    </span>
                    <span className="cm-room-text">
                      <strong>{c.name}</strong>
                      <small>{t('cm.voice')}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : tab === 'events' ? (
          <div className="cm-pane">
            <UpcomingEvents server={server} channels={channels} />
          </div>
        ) : (
          <div className="cm-pane">
            <ul className="cm-members">
              {[...members]
                .map((m) => ({ m, u: users[`users/${m.uid}`], on: presenceOf(users[`users/${m.uid}`], now) !== 'offline' }))
                .sort((a, b) => Number(b.on) - Number(a.on) || (a.m.uid === server.ownerId ? -1 : b.m.uid === server.ownerId ? 1 : 0))
                .map(({ m, u, on }) => (
                  <li key={m.uid}>
                    <button type="button" className="cm-member" onClick={() => navigate(`/channels/@me/profile?u=${m.uid}`)}>
                      <span className="cm-member-pic">
                        <Avatar user={u ?? null} size={52} fallbackId={m.uid} />
                        {on ? <i aria-label={t('cm.online')} /> : null}
                      </span>
                      <strong>{m.nick || u?.displayName || '…'}</strong>
                      {m.uid === server.ownerId ? <small>{t('cm.owner')}</small> : null}
                    </button>
                  </li>
                ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

/** A voice room with people in it: who is there, and a button to join. */
export function LiveRoom({ server, channel, withSpace }: { server: Server; channel: Channel; withSpace?: boolean }) {
  const t = useT();
  const basePath = `servers/${server.id}/channels/${channel.id}`;
  const peers = useRoomPeers(basePath);
  const users = useUsers((peers ?? []).slice(0, 5).map((p) => p.uid));
  if (!peers?.length) return null;
  return (
    <section className="home-live">
      <div className="home-live-head">
        <span className="live-badge">
          <Radio size={14} aria-hidden /> {t('home.liveNow')}
        </span>
        <span className="home-live-count">{t('home.listening', { n: peers.length })}</span>
      </div>
      <h3>
        {channel.name}
        {withSpace ? <span className="home-live-space"> · {server.name}</span> : null}
      </h3>
      <div className="home-live-foot">
        <div className="avatar-stack">
          {peers.slice(0, 5).map((p) => (
            <Avatar key={p.uid} user={users[`users/${p.uid}`]} size={30} noFrame />
          ))}
          {peers.length > 5 ? <span className="avatar-more">+{peers.length - 5}</span> : null}
        </div>
        <Button
          size="sm"
          onClick={() => {
            navigate(`/channels/${server.id}/${channel.id}`);
            joinRoom(voiceRoom(server.id, channel.id, `${channel.name} / ${server.name}`)).then((err) => err && toast(t('call.unsupported'), 'error'), toastError);
          }}
        >
          {t('home.join')}
        </Button>
      </div>
    </section>
  );
}

/** The newest message in the announcements room. */
function Announcement({ server, channel }: { server: Server; channel: Channel }) {
  const t = useT();
  const target = useMemo(() => channelTarget(server.id, channel.id), [server.id, channel.id]);
  const msgs = useMessages(target, 1);
  const m = msgs?.[msgs.length - 1];
  const author = useUsers(m ? [m.authorId] : [])[`users/${m?.authorId}`];
  if (!m || m.kind !== 'default') return null;
  return (
    <section className="home-card home-announce">
      <h3 className="home-card-title">
        <Megaphone size={16} aria-hidden /> {t('home.announcement')}
      </h3>
      <div className="home-announce-head">
        <Avatar user={author} size={28} noFrame />
        <strong>{author?.displayName ?? '…'}</strong>
        <time>{formatStamp(m.createdAt, t('c.today'), t('c.yesterday'))}</time>
      </div>
      <p dir="auto">{plainText(m.content, () => '…').slice(0, 400) || '📎'}</p>
      <button type="button" className="home-link" onClick={() => navigate(`/channels/${server.id}/${channel.id}`)}>
        {t('home.openRoom', { name: channel.name })}
      </button>
    </section>
  );
}

function UpcomingEvents({ server, channels }: { server: Server; channels: Channel[] }) {
  const t = useT();
  const events = useEvents(server.id);
  const me = myUid();
  return (
    <section className="home-card">
      <h3 className="home-card-title">
        <CalendarDays size={16} aria-hidden /> {t('ev.events')}
      </h3>
      {events?.length ? (
        <ul className="home-events">
          {events.slice(0, 3).map((e: ServerEvent) => {
            const d = new Date(e.startAt);
            const going = e.interested.includes(me);
            const where = e.channelId ? channels.find((c) => c.id === e.channelId)?.name : e.place;
            return (
              <li key={e.id} className="home-event">
                <div className="event-date" aria-hidden>
                  <span>{new Intl.DateTimeFormat(document.documentElement.lang || 'en', { month: 'short' }).format(d)}</span>
                  <strong>{d.getDate()}</strong>
                </div>
                <div className="home-event-text">
                  <strong>{e.name}</strong>
                  <span>
                    {d.toLocaleTimeString(document.documentElement.lang || 'en', { hour: 'numeric', minute: '2-digit' })}
                    {where ? ` · ${where}` : ''} · {t('ev.interestedN', { n: e.interested.length })}
                  </span>
                </div>
                <Button size="sm" variant={going ? 'primary' : 'secondary'} aria-pressed={going} onClick={() => setInterested(server.id, e.id, !going).catch(toastError)}>
                  <Star size={15} fill={going ? 'currentColor' : 'none'} aria-hidden /> {t('ev.interested')}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="home-empty">{t('home.noEvents')}</p>
      )}
    </section>
  );
}

/** The busiest threads and forum posts lately. */
function TopPosts({ server, channels }: { server: Server; channels: Channel[] }) {
  const t = useT();
  // Only threads of rooms you can see (the rules check each room).
  const ids = channels.filter((c) => c.type !== 'voice').map((c) => c.id).slice(0, 30);
  const list = useLiveQuery(ids.length ? `recentThreads:${server.id}:${ids.join(',')}` : null, () => query(collection(db, 'servers', server.id, 'threads'), where('parentId', 'in', ids), limit(60)), toThread);
  const top = useMemo(() => (list ?? []).filter((x) => !x.archived && x.count > 0).sort((a, b) => b.count - a.count).slice(0, 3), [list]);
  if (!top.length) return null;
  return (
    <section className="home-card">
      <h3 className="home-card-title">
        <MessagesSquare size={16} aria-hidden /> {t('home.topPosts')}
      </h3>
      <ul className="home-posts">
        {top.map((p) => (
          <li key={p.id}>
            <button type="button" className="home-post" onClick={() => navigate(`/channels/${server.id}/${p.parentId}/t/${p.id}`)}>
              <strong dir="auto">{p.name}</strong>
              <span>
                {p.forum ? '' : '#'}
                {channels.find((c) => c.id === p.parentId)?.name ?? ''} · {t('th.count', { n: p.count })}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
