// Home: everything you missed across your spaces in one place, with moments,
// who is live right now and your recent conversations.
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { Bell, Menu as MenuIcon, PartyPopper, Search, Sun, Volume2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Avatar, GroupAvatar, ServerIcon } from '../components/Avatar';
import { toast, toastError } from '../components/ui';
import { joinRoom, voiceRoom } from '../lib/call';
import { channelKey, isDmUnread, isUnread, useVisibleChannels, useDms, useInbox, useMyServerIds, useReadStates, useServer, useUser } from '../data/hooks';
import { toMessage } from '../data/models';
import { myUid, now$, useMe } from '../data/session';
import type { Channel, DmChannel, InboxItem, Message } from '../data/types';
import { db } from '../firebase';
import { useT } from '../lib/i18n';
import { plainText } from '../lib/markdown';
import { navigate } from '../lib/router';
import { formatRelative } from '../lib/time';
import { useDmTitle } from './Sidebars';
import { useRoomPeers } from './Call';
import { SquareButton } from './PhonePages';
import { MomentsStrip } from './Moments';
import { mobile$, openOverlay } from './state';

const DAY = 86400000;

export function CatchUp() {
  const t = useT();
  const me = useMe();
  const now = now$.use();
  const hour = new Date(now).getHours();
  const greet = hour < 5 ? t('cu.night') : hour < 12 ? t('cu.morning') : hour < 18 ? t('cu.afternoon') : t('cu.evening');
  const sids = useMyServerIds() ?? [];
  const chans = useVisibleChannels(sids);
  const reads = useReadStates();
  const inbox = useInbox() ?? [];
  const uid = myUid();

  const unreadInbox = inbox.filter((i) => i.at > (reads?.[i.serverId ? channelKey({ serverId: i.serverId, channelId: i.channelId }) : `dm:${i.channelId}`] ?? 0));
  const missedMentions = unreadInbox.filter((i) => i.serverId).slice(0, 6);
  const unreadBySpace = sids
    .map((sid) => ({ sid, rooms: (chans[`channels:${sid}`] ?? []).filter((c) => c.type !== 'voice' && isUnread(c, sid, reads, uid)) }))
    .filter((x) => x.rooms.length);
  const voice = sids.flatMap((sid) => (chans[`channels:${sid}`] ?? []).filter((c) => c.type === 'voice').map((c) => ({ sid, c }))).slice(0, 10);
  const top = useTopReacted(sids, chans);
  const count = missedMentions.length + unreadBySpace.length + (top ? 1 : 0);

  return (
    <div className="catchup">
      <header className="chat-header catchup-bar">
        <button type="button" className="icon-btn mobile-only" aria-label={t('nav.openMenu')} onClick={() => mobile$.set('nav')}>
          <MenuIcon size={22} />
        </button>
        <div className="chat-heading">
          <Sun size={20} className="chat-title-icon" aria-hidden />
          <h1 className="chat-title">{t('cu.title')}</h1>
        </div>
      </header>
      <div className="catchup-scroll">
        <div className="today-head">
          <span className="today-avatar">
            <Avatar user={me} size={42} noFrame />
          </span>
          <div className="today-hello">
            <span>{greet}</span>
            <strong>{me?.displayName ?? ''}</strong>
          </div>
          <SquareButton label={t('c.search')} onClick={() => openOverlay({ kind: 'switcher' })}>
            <Search size={20} />
          </SquareButton>
          <SquareButton label={t('nav.inbox')} onClick={() => navigate('/channels/@me/mentions')} dot={unreadInbox.length > 0}>
            <Bell size={20} />
          </SquareButton>
        </div>
        <MomentsStrip />
        <div className="catchup-live">
          {voice.map(({ sid, c }) => (
            <LiveCardIn key={`${sid}:${c.id}`} sid={sid} channel={c} />
          ))}
        </div>
        <section className="today-section">
          <div className="today-section-head">
            <h2>{t('cu.missed')}</h2>
            {count ? <span className="today-count">{t('cu.things', { n: count })}</span> : null}
          </div>
          {count === 0 ? (
            <p className="catchup-done">
              <PartyPopper size={18} aria-hidden /> {t('cu.allCaught')}
            </p>
          ) : (
            <ul className="missed-list">
              {missedMentions.map((i) => (
                <MissedMention key={i.id} item={i} />
              ))}
              {top ? <TopReacted sid={top.sid} channel={top.channel} msg={top.msg} /> : null}
              {unreadBySpace.map((x) => (
                <UnreadSpace key={x.sid} sid={x.sid} rooms={x.rooms} />
              ))}
            </ul>
          )}
        </section>
        <RecentDms />
      </div>
    </div>
  );
}

/** "Live now": a voice room with people in it, and a button to join. */
function LiveCardIn({ sid, channel }: { sid: string; channel: Channel }) {
  const t = useT();
  const server = useServer(sid);
  const peers = useRoomPeers(`servers/${sid}/channels/${channel.id}`);
  if (!server || !peers?.length) return null;
  return (
    <div className="live-card">
      <span className="live-card-icon" aria-hidden>
        <Volume2 size={22} />
      </span>
      <span className="live-card-text">
        <span className="live-card-kicker">
          {t('home.liveNow')} · {t('home.listening', { n: peers.length })}
        </span>
        <strong>{channel.name}</strong>
        <span className="live-card-where">{server.name}</span>
      </span>
      <button
        type="button"
        className="live-card-join"
        onClick={() => {
          navigate(`/channels/${sid}/${channel.id}`);
          joinRoom(voiceRoom(sid, channel.id, `${channel.name} / ${server.name}`)).then((err) => err && toast(t('call.unsupported'), 'error'), toastError);
        }}
      >
        {t('home.join')}
      </button>
    </div>
  );
}

function SpaceTile({ sid, size = 36 }: { sid: string | null; size?: number }) {
  const server = useServer(sid);
  return server ? <ServerIcon name={server.name} icon={server.icon} id={server.id} size={size} /> : <span className="space-tile-blank" style={{ width: size, height: size }} />;
}

function MissedMention({ item }: { item: InboxItem }) {
  const t = useT();
  const author = useUser(item.authorId);
  const server = useServer(item.serverId);
  const reply = item.kind === 'reply';
  const url = `/channels/${item.serverId}/${item.channelId}${item.threadId ? `/t/${item.threadId}` : ''}?m=${item.messageId}`;
  return (
    <li>
      <button type="button" className="missed-item" onClick={() => navigate(url)}>
        <span className="missed-icon">
          <SpaceTile sid={item.serverId} />
        </span>
        <span className="missed-text">
          <span className="missed-line">
            <b className={reply ? 'tag-reply' : 'tag-mention'}>{reply ? t('cu.replied') : t('cu.mentioned')}</b> · {server?.name ?? ''} · {formatRelative(item.at)}
          </span>
          <span className="missed-snippet" dir="auto">
            {author?.displayName ?? '…'}: <span>{item.snippet}</span>
          </span>
        </span>
      </button>
    </li>
  );
}

function UnreadSpace({ sid, rooms }: { sid: string; rooms: Channel[] }) {
  const t = useT();
  const server = useServer(sid);
  if (!server) return null;
  const first = [...rooms].sort((a, b) => b.lastMessageAt - a.lastMessageAt)[0];
  return (
    <li>
      <button type="button" className="missed-item" onClick={() => navigate(`/channels/${sid}/${first.id}`)}>
        <span className="missed-icon">
          <SpaceTile sid={sid} />
        </span>
        <span className="missed-text">
          <span className="missed-line">
            <b className="tag-new">{rooms.length === 1 ? t('cu.newIn1') : t('cu.newIn', { n: rooms.length })}</b> · {server.name}
          </span>
          <span className="missed-snippet">
            <span>
              {rooms
                .slice(0, 4)
                .map((r) => `#${r.name}`)
                .join('  ')}
            </span>
          </span>
        </span>
      </button>
    </li>
  );
}

function TopReacted({ sid, channel, msg }: { sid: string; channel: Channel; msg: Message }) {
  const t = useT();
  const server = useServer(sid);
  const author = useUser(msg.authorId);
  const n = Object.values(msg.reactions).reduce((a, u) => a + u.length, 0);
  return (
    <li>
      <button type="button" className="missed-item" onClick={() => navigate(`/channels/${sid}/${channel.id}?m=${msg.id}`)}>
        <span className="missed-icon">
          <SpaceTile sid={sid} />
        </span>
        <span className="missed-text">
          <span className="missed-line">
            <b className="tag-top">{t('cu.top')}</b> · {server?.name ?? ''} · {t('cu.reactions', { n })}
          </span>
          <span className="missed-snippet" dir="auto">
            {author?.displayName ?? '…'}: <span>{plainText(msg.content, () => '…').slice(0, 140) || '📎'}</span>
          </span>
        </span>
      </button>
    </li>
  );
}

/** The message with the most reactions today in your busiest rooms (looked up once, then kept a while). */
const topCache = new Map<string, { at: number; value: { sid: string; channel: Channel; msg: Message } | null }>();
function useTopReacted(sids: string[], chans: Record<string, Channel[] | undefined>) {
  const now = Date.now();
  const rooms = useMemo(
    () =>
      sids
        .flatMap((sid) => (chans[`channels:${sid}`] ?? []).filter((c) => (c.type === 'text' || c.type === 'announcement') && c.lastMessageAt > now - DAY).map((c) => ({ sid, c })))
        .sort((a, b) => b.c.lastMessageAt - a.c.lastMessageAt)
        .slice(0, 6),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sids.join(','), chans],
  );
  const key = rooms.map((r) => `${r.sid}/${r.c.id}`).join(',');
  const [value, setValue] = useState(() => topCache.get(key)?.value ?? null);
  useEffect(() => {
    const hit = topCache.get(key);
    if (hit && Date.now() - hit.at < 10 * 60000) return setValue(hit.value);
    if (!rooms.length) return setValue(null);
    let live = true;
    Promise.all(
      rooms.map(({ sid, c }) =>
        getDocs(query(collection(db, 'servers', sid, 'channels', c.id, 'messages'), orderBy('createdAt', 'desc'), limit(25)))
          .then((qs) => qs.docs.map((d) => ({ sid, channel: c, msg: toMessage(d.id, d.data()) })))
          .catch(() => []),
      ),
    ).then((lists) => {
      let best: { sid: string; channel: Channel; msg: Message } | null = null;
      let most = 1;
      for (const x of lists.flat()) {
        if (x.msg.createdAt < Date.now() - DAY || x.msg.kind !== 'default') continue;
        const n = Object.values(x.msg.reactions).reduce((a, u) => a + u.length, 0);
        if (n > most) {
          most = n;
          best = x;
        }
      }
      topCache.set(key, { at: Date.now(), value: best });
      if (live) setValue(best);
    });
    return () => {
      live = false;
    };
  }, [key, rooms]);
  return value;
}

function RecentDms() {
  const t = useT();
  const dms = useDms();
  const reads = useReadStates();
  const uid = myUid();
  if (!dms?.length) return null;
  const list = [...dms].sort((a, b) => Number(isDmUnread(b, reads, uid)) - Number(isDmUnread(a, reads, uid)) || b.lastMessageAt - a.lastMessageAt).slice(0, 5);
  return (
    <section className="today-section">
      <div className="today-section-head">
        <h2>{t('tab.messages')}</h2>
        <button type="button" className="today-more" onClick={() => navigate('/channels/@me/messages')}>
          {t('pp.seeAll')}
        </button>
      </div>
      <ul className="catchup-dms">
        {list.map((d) => (
          <DmLine key={d.id} dm={d} unread={isDmUnread(d, reads, uid)} />
        ))}
      </ul>
    </section>
  );
}

/** A conversation in a list: who, the last message, when, and whether it is new. */
export function DmLine({ dm, unread }: { dm: DmChannel; unread: boolean }) {
  const { name, other } = useDmTitle(dm);
  const t = useT();
  const gone = dm.ttl > 0;
  return (
    <li>
      <button type="button" className={unread ? 'catchup-dm is-unread' : 'catchup-dm'} onClick={() => navigate(`/channels/@me/${dm.id}`)}>
        {dm.type === 'dm' ? <Avatar user={other} size={48} status noFrame /> : <GroupAvatar ids={dm.members} icon={dm.icon} name={name} size={48} />}
        <span className="dm-line-text">
          <strong>{name}</strong>
          <span className="dm-line-snippet">{gone ? t('ttl.title') : dm.lastSnippet || '…'}</span>
        </span>
        <span className="dm-line-side">
          <time>{shortWhen(dm.lastMessageAt)}</time>
          {unread ? <span className="count-dot" aria-label={t('rail.new')} /> : null}
        </span>
      </button>
    </li>
  );
}

/** A time today, "yesterday", or a short date. */
function shortWhen(ms: number) {
  const d = new Date(ms);
  const lang = document.documentElement.lang || 'en';
  if (d.toDateString() === new Date().toDateString()) return d.toLocaleTimeString(lang, { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === new Date(Date.now() - 86400000).toDateString()) return new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(-1, 'day');
  return d.toLocaleDateString(lang, { day: 'numeric', month: 'short' });
}
