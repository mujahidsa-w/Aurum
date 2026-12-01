// Home: everything you missed across your spaces in one place, with moments,
// who is live right now and your recent conversations.
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { AtSign, CornerUpLeft, Flame, Menu as MenuIcon, PartyPopper, Sun } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Avatar, ServerIcon } from '../components/Avatar';
import { channelKey, isDmUnread, isUnread, useAllChannels, useDms, useInbox, useMyServerIds, useReadStates, useServer, useUser } from '../data/hooks';
import { toMessage } from '../data/models';
import { myUid, now$, useMe } from '../data/session';
import type { Channel, DmChannel, InboxItem, Message } from '../data/types';
import { db } from '../firebase';
import { useT } from '../lib/i18n';
import { plainText } from '../lib/markdown';
import { navigate } from '../lib/router';
import { formatRelative } from '../lib/time';
import { useDmTitle } from './Sidebars';
import { LiveRoom } from './SpaceHome';
import { MomentsStrip } from './Moments';
import { mobile$ } from './state';

const DAY = 86400000;

export function CatchUp() {
  const t = useT();
  const me = useMe();
  const now = now$.use();
  const hour = new Date(now).getHours();
  const greet = hour < 5 ? t('cu.night') : hour < 12 ? t('cu.morning') : hour < 18 ? t('cu.afternoon') : t('cu.evening');
  const sids = useMyServerIds() ?? [];
  const chans = useAllChannels(sids);
  const reads = useReadStates();
  const inbox = useInbox() ?? [];
  const uid = myUid();

  const missedMentions = inbox.filter((i) => i.serverId && i.at > (reads?.[channelKey({ serverId: i.serverId, channelId: i.channelId })] ?? 0)).slice(0, 6);
  const unreadBySpace = sids
    .map((sid) => ({ sid, rooms: (chans[`channels:${sid}`] ?? []).filter((c) => c.type !== 'voice' && isUnread(c, sid, reads, uid)) }))
    .filter((x) => x.rooms.length);
  const voice = sids.flatMap((sid) => (chans[`channels:${sid}`] ?? []).filter((c) => c.type === 'voice').map((c) => ({ sid, c }))).slice(0, 10);
  const top = useTopReacted(sids, chans);
  const count = missedMentions.length + unreadBySpace.length + (top ? 1 : 0);

  return (
    <div className="catchup">
      <header className="chat-header">
        <button type="button" className="icon-btn mobile-only" aria-label={t('nav.openMenu')} onClick={() => mobile$.set('nav')}>
          <MenuIcon size={22} />
        </button>
        <div className="chat-heading">
          <Sun size={20} className="chat-title-icon" aria-hidden />
          <h1 className="chat-title">{t('cu.title')}</h1>
        </div>
      </header>
      <div className="catchup-scroll">
        <div className="catchup-greet">
          <Avatar user={me} size={44} />
          <div>
            <span>{greet}</span>
            <strong>{me?.displayName ?? ''}</strong>
          </div>
        </div>
        <MomentsStrip />
        <div className="catchup-live">
          {voice.map(({ sid, c }) => (
            <LiveRoomIn key={`${sid}:${c.id}`} sid={sid} channel={c} />
          ))}
        </div>
        <section className="home-card catchup-missed">
          <div className="catchup-missed-head">
            <h2>{t('cu.missed')}</h2>
            {count ? <span className="badge is-muted">{t('cu.things', { n: count })}</span> : null}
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

function LiveRoomIn({ sid, channel }: { sid: string; channel: Channel }) {
  const server = useServer(sid);
  return server ? <LiveRoom server={server} channel={channel} withSpace /> : null;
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
          <Avatar user={author} size={36} noFrame />
          <span className={reply ? 'missed-kind is-reply' : 'missed-kind'}>{reply ? <CornerUpLeft size={11} /> : <AtSign size={11} />}</span>
        </span>
        <span className="missed-text">
          <span className="missed-line">
            <strong>{author?.displayName ?? '…'}</strong> {reply ? t('cu.replied') : t('cu.mentioned')} · {server?.name ?? ''} · {formatRelative(item.at)}
          </span>
          <span className="missed-snippet" dir="auto">
            {item.snippet}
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
          <ServerIcon name={server.name} icon={server.icon} id={server.id} size={36} />
        </span>
        <span className="missed-text">
          <span className="missed-line">
            <strong>{server.name}</strong> · {t('cu.newIn', { n: rooms.length })}
          </span>
          <span className="missed-snippet">
            {rooms
              .slice(0, 4)
              .map((r) => `#${r.name}`)
              .join('  ')}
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
          <Avatar user={author} size={36} noFrame />
          <span className="missed-kind is-hot">
            <Flame size={11} />
          </span>
        </span>
        <span className="missed-text">
          <span className="missed-line">
            <strong>{t('cu.top')}</strong> · {server?.name ?? ''} · {t('cu.reactions', { n })}
          </span>
          <span className="missed-snippet" dir="auto">
            {author?.displayName ?? '…'}: {plainText(msg.content, () => '…').slice(0, 140) || '📎'}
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
    <section className="home-card">
      <h3 className="home-card-title">{t('nav.dms')}</h3>
      <ul className="catchup-dms">
        {list.map((d) => (
          <DmLine key={d.id} dm={d} unread={isDmUnread(d, reads, uid)} />
        ))}
      </ul>
    </section>
  );
}

function DmLine({ dm, unread }: { dm: DmChannel; unread: boolean }) {
  const { name, other } = useDmTitle(dm);
  const t = useT();
  const gone = dm.ttl > 0;
  return (
    <li>
      <button type="button" className={unread ? 'catchup-dm is-unread' : 'catchup-dm'} onClick={() => navigate(`/channels/@me/${dm.id}`)}>
        <Avatar user={other} size={40} status />
        <span className="missed-text">
          <span className="missed-line">
            <strong>{name}</strong>
          </span>
          <span className="missed-snippet" dir="auto">
            {gone ? t('ttl.title') : dm.lastSnippet || '…'}
          </span>
        </span>
        <time>{formatRelative(dm.lastMessageAt)}</time>
        {unread ? <span className="home-room-dot" aria-label={t('rail.new')} /> : null}
      </button>
    </li>
  );
}

