import {
  Archive,
  CalendarDays,
  Check,
  Clock,
  MapPin,
  MessagesSquare,
  Pencil,
  Plus,
  Star,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Avatar, ServerIcon } from '../components/Avatar';
import { Button, closePopover, confirmDialog, Modal, openPopover, Switch, TextArea, Tip, toast, toastError } from '../components/ui';
import {
  createEvent,
  createForumPost,
  deleteEvent,
  setInterested,
  updateEvent,
  updateServer,
  updateThread,
  type EventInput,
} from '../data/api';
import { useEvents, useThreads, useUser, useUsers } from '../data/hooks';
import { myUid } from '../data/session';
import type { Channel, Server, ServerEvent, Thread, Welcome } from '../data/types';
import { joinRoom, voiceRoom } from '../lib/call';
import { useT } from '../lib/i18n';
import { plainText } from '../lib/markdown';
import { navigate } from '../lib/router';
import { formatDate, formatRelative, formatTime } from '../lib/time';

export function useMedia(q: string) {
  return useSyncExternalStore(
    (fn) => {
      const m = window.matchMedia(q);
      m.addEventListener('change', fn);
      return () => m.removeEventListener('change', fn);
    },
    () => window.matchMedia(q).matches,
  );
}

// ---------- threads ----------
export function ThreadChip({ thread, onOpen, nameOf }: { thread: Thread; onOpen: () => void; nameOf: (uid: string) => string }) {
  const t = useT();
  return (
    <button type="button" className="thread-chip" onClick={onOpen}>
      <MessagesSquare size={15} aria-hidden />
      <strong>{thread.name}</strong>
      <span>{thread.count === 1 ? t('th.count1') : thread.count ? t('th.count', { n: thread.count }) : t('th.noReplies')}</span>
      {thread.count ? (
        <span className="thread-chip-last">
          {nameOf(thread.lastMessageBy)} · {formatRelative(thread.lastMessageAt)}
        </span>
      ) : null}
    </button>
  );
}

function ThreadList({ serverId, channelId, threads }: { serverId: string; channelId: string; threads: Thread[] }) {
  const t = useT();
  const active = threads.filter((x) => !x.archived);
  const archived = threads.filter((x) => x.archived);
  const row = (x: Thread) => (
    <li key={x.id}>
      <button
        type="button"
        className="thread-row"
        onClick={() => {
          closePopover();
          navigate(`/channels/${serverId}/${channelId}/t/${x.id}`);
        }}
      >
        <MessagesSquare size={16} aria-hidden />
        <span className="thread-row-name">{x.name}</span>
        <span className="thread-row-meta">
          {x.count === 1 ? t('th.count1') : t('th.count', { n: x.count })} · {formatRelative(x.lastMessageAt)}
        </span>
      </button>
    </li>
  );
  return (
    <div className="thread-list">
      <h3 className="thread-list-head">{t('th.threads')}</h3>
      {threads.length === 0 ? <p className="thread-empty">{t('th.none')}</p> : null}
      {active.length ? <ul>{active.map(row)}</ul> : null}
      {archived.length ? (
        <>
          <h4 className="thread-list-sub">{t('th.archived')}</h4>
          <ul>{archived.map(row)}</ul>
        </>
      ) : null}
    </div>
  );
}

export function ThreadsButton({ serverId, channelId, threads }: { serverId: string; channelId: string; threads: Thread[] }) {
  const t = useT();
  const live = threads.filter((x) => !x.archived).length;
  return (
    <Tip label={t('th.threads')}>
      <button
        type="button"
        className="icon-btn thread-btn"
        aria-label={t('th.threads')}
        onClick={(e) => openPopover(e.currentTarget, <ThreadList serverId={serverId} channelId={channelId} threads={threads} />, 'bottom', 'end')}
      >
        <MessagesSquare size={20} />
        {live ? <span className="thread-btn-count">{live}</span> : null}
      </button>
    </Tip>
  );
}

/** Thread header tools: rename and archive, for whoever started it or can manage messages. */
export function ThreadTools({ serverId, thread, canManage, onClose }: { serverId: string; thread: Thread; canManage: boolean; onClose: () => void }) {
  const t = useT();
  const mine = thread.createdBy === myUid() || canManage;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(thread.name);
  return (
    <>
      {mine ? (
        <>
          <Tip label={t('th.rename')}>
            <button type="button" className="icon-btn" aria-label={t('th.rename')} onClick={() => setEditing(true)}>
              <Pencil size={18} />
            </button>
          </Tip>
          <Tip label={thread.archived ? t('th.unarchive') : t('th.archive')}>
            <button
              type="button"
              className={['icon-btn', thread.archived && 'is-active'].filter(Boolean).join(' ')}
              aria-label={thread.archived ? t('th.unarchive') : t('th.archive')}
              onClick={() => updateThread(serverId, thread.id, { archived: !thread.archived, name: thread.name }).catch(toastError)}
            >
              <Archive size={18} />
            </button>
          </Tip>
        </>
      ) : null}
      <Tip label={t('c.close')}>
        <button type="button" className="icon-btn" aria-label={t('c.close')} onClick={onClose}>
          <X size={20} />
        </button>
      </Tip>
      <Modal
        open={editing}
        onClose={() => setEditing(false)}
        title={t('th.rename')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditing(false)}>
              {t('c.cancel')}
            </Button>
            <Button
              disabled={!name.trim()}
              onClick={() => {
                updateThread(serverId, thread.id, { name: name.trim().slice(0, 100), archived: thread.archived }).catch(toastError);
                setEditing(false);
              }}
            >
              {t('c.save')}
            </Button>
          </>
        }
      >
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoFocus aria-label={t('th.name')} dir="auto" />
      </Modal>
    </>
  );
}

// ---------- forum channels ----------
function PostCard({ post, serverId, channelId }: { post: Thread; serverId: string; channelId: string }) {
  const author = useUser(post.createdBy);
  return (
    <li>
      <button type="button" className={['post-card', post.archived && 'is-archived'].filter(Boolean).join(' ')} onClick={() => navigate(`/channels/${serverId}/${channelId}/t/${post.id}`)}>
        <div className="post-head">
          <Avatar user={author} size={22} noFrame />
          <span className="post-author">{author?.displayName ?? '…'}</span>
          <span className="post-time">{formatRelative(post.createdAt)}</span>
        </div>
        <strong className="post-title" dir="auto">
          {post.name}
        </strong>
        {post.snippet ? (
          <p className="post-snippet" dir="auto">
            {post.snippet}
          </p>
        ) : null}
        <div className="post-foot">
          {post.tags.map((tag) => (
            <span key={tag} className="tag-chip">
              {tag}
            </span>
          ))}
          <span className="post-count">
            <MessagesSquare size={14} aria-hidden /> {Math.max(0, post.count - 1)}
          </span>
          <span className="post-last">{formatRelative(post.lastMessageAt)}</span>
        </div>
      </button>
    </li>
  );
}

export function ForumView({ server, channel, header }: { server: Server; channel: Channel; header: ReactNode }) {
  const t = useT();
  const posts = useThreads(server.id, channel.id);
  const [tag, setTag] = useState<string | null>(null);
  const [newPost, setNewPost] = useState(false);
  const shown = (posts ?? []).filter((p) => p.forum && (!tag || p.tags.includes(tag)));
  return (
    <div className="chat is-forum">
      {header}
      <div className="forum-body">
        <div className="forum-top">
          <div className="forum-intro">
            <h2>{channel.name}</h2>
            {channel.topic ? <p dir="auto">{channel.topic}</p> : <p>{t('fo.sub')}</p>}
          </div>
          <Button onClick={() => setNewPost(true)}>
            <Plus size={16} /> {t('fo.new')}
          </Button>
        </div>
        {channel.tags.length ? (
          <div className="forum-tags" role="toolbar" aria-label={t('fo.tags')}>
            <button type="button" className={!tag ? 'tag-filter is-on' : 'tag-filter'} onClick={() => setTag(null)}>
              {t('fo.all')}
            </button>
            {channel.tags.map((x) => (
              <button key={x} type="button" className={tag === x ? 'tag-filter is-on' : 'tag-filter'} onClick={() => setTag(tag === x ? null : x)}>
                {x}
              </button>
            ))}
          </div>
        ) : null}
        {posts === undefined ? null : shown.length ? (
          <ul className="post-list">
            {shown.map((p) => (
              <PostCard key={p.id} post={p} serverId={server.id} channelId={channel.id} />
            ))}
          </ul>
        ) : (
          <div className="forum-empty">
            <MessagesSquare size={36} aria-hidden />
            <p>{tag ? t('fo.noneTag') : t('fo.none')}</p>
          </div>
        )}
      </div>
      {newPost ? <NewPostModal server={server} channel={channel} onClose={() => setNewPost(false)} /> : null}
    </div>
  );
}

function NewPostModal({ server, channel, onClose }: { server: Server; channel: Channel; onClose: () => void }) {
  const t = useT();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open
      onClose={onClose}
      title={t('fo.new')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('c.cancel')}
          </Button>
          <Button
            disabled={!title.trim() || !body.trim()}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const id = await createForumPost(server.id, channel.id, title, body.trim(), [], tags, plainText(body, () => '…'));
                onClose();
                navigate(`/channels/${server.id}/${channel.id}/t/${id}`);
              } catch (e) {
                toastError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('fo.post')}
          </Button>
        </>
      }
    >
      <div className="stack">
        <label className="field">
          <span className="field-label">{t('fo.title')}</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} autoFocus dir="auto" />
        </label>
        <TextArea label={t('fo.body')} value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} rows={6} dir="auto" />
        {channel.tags.length ? (
          <div className="field">
            <span className="field-label">{t('fo.tags')}</span>
            <div className="forum-tags">
              {channel.tags.map((x) => {
                const on = tags.includes(x);
                return (
                  <button
                    key={x}
                    type="button"
                    className={on ? 'tag-filter is-on' : 'tag-filter'}
                    aria-pressed={on}
                    onClick={() => setTags((l) => (on ? l.filter((y) => y !== x) : [...l, x].slice(0, 5)))}
                  >
                    {on ? <Check size={13} /> : null} {x}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

// ---------- events ----------
const isLive = (e: ServerEvent, now = Date.now()) => e.startAt <= now && now < e.endAt;

/** At the top of a server's channel list: events, and the one happening now. */
export function EventsRow({ server, channels, canManage }: { server: Server; channels: Channel[]; canManage: boolean }) {
  const t = useT();
  const events = useEvents(server.id);
  const [open, setOpen] = useState(false);
  const live = events?.find((e) => isLive(e));
  if (!events) return null;
  return (
    <>
      {live ? (
        <button type="button" className="event-live" onClick={() => setOpen(true)}>
          <span className="event-live-dot" aria-hidden />
          <span className="event-live-text">
            <small>{t('ev.liveNow')}</small>
            <strong>{live.name}</strong>
          </span>
        </button>
      ) : null}
      <button type="button" className="side-link events-link" onClick={() => setOpen(true)}>
        <CalendarDays size={18} aria-hidden />
        <span>{t('ev.events')}</span>
        {events.length ? <span className="badge is-muted">{events.length}</span> : null}
      </button>
      {open ? <EventsModal server={server} channels={channels} events={events} canManage={canManage} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function EventCard({ e, server, channels, canManage, onEdit }: { e: ServerEvent; server: Server; channels: Channel[]; canManage: boolean; onEdit: () => void }) {
  const t = useT();
  const me = myUid();
  const going = e.interested.includes(me);
  const live = isLive(e);
  const ch = e.channelId ? channels.find((c) => c.id === e.channelId) : null;
  const people = useUsers(e.interested.slice(0, 5));
  const d = new Date(e.startAt);
  return (
    <li className={['event-card', live && 'is-live'].filter(Boolean).join(' ')}>
      <div className="event-date" aria-hidden>
        <span>{new Intl.DateTimeFormat(document.documentElement.lang || 'en', { month: 'short' }).format(d)}</span>
        <strong>{d.getDate()}</strong>
      </div>
      <div className="event-main">
        {live ? <span className="event-badge">{t('ev.liveNow')}</span> : <span className="event-when">{formatRelative(e.startAt)}</span>}
        <strong className="event-name" dir="auto">
          {e.name}
        </strong>
        <p className="event-meta">
          <Clock size={14} aria-hidden /> {formatDate(e.startAt)} · {formatTime(e.startAt)} – {formatTime(e.endAt)}
        </p>
        {ch || e.place ? (
          <p className="event-meta">
            {ch ? <Volume2 size={14} aria-hidden /> : <MapPin size={14} aria-hidden />} {ch ? ch.name : e.place}
          </p>
        ) : null}
        {e.description ? (
          <p className="event-desc" dir="auto">
            {e.description}
          </p>
        ) : null}
        <div className="event-foot">
          <span className="event-people">
            {e.interested.slice(0, 5).map((u) => (
              <Avatar key={u} user={people[`users/${u}`]} size={20} noFrame />
            ))}
            <span>{t('ev.interestedN', { n: e.interested.length })}</span>
          </span>
          <div className="event-actions">
            {live && ch ? (
              <Button
                size="sm"
                onClick={() => {
                  navigate(`/channels/${server.id}/${ch.id}`);
                  joinRoom(voiceRoom(server.id, ch.id, `${ch.name} / ${server.name}`));
                }}
              >
                <Volume2 size={15} /> {t('call.join')}
              </Button>
            ) : null}
            <Button size="sm" variant={going ? 'primary' : 'secondary'} aria-pressed={going} onClick={() => setInterested(server.id, e.id, !going).catch(toastError)}>
              <Star size={15} fill={going ? 'currentColor' : 'none'} /> {t('ev.interested')}
            </Button>
            {canManage ? (
              <>
                <button type="button" className="icon-btn icon-btn-sm" aria-label={t('c.edit')} onClick={onEdit}>
                  <Pencil size={16} />
                </button>
                <button
                  type="button"
                  className="icon-btn icon-btn-sm"
                  aria-label={t('c.delete')}
                  onClick={async () => {
                    if (await confirmDialog({ title: t('ev.delete'), body: t('ev.deleteBody', { name: e.name }), danger: true, confirmLabel: t('c.delete') }))
                      deleteEvent(server.id, e.id).catch(toastError);
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </li>
  );
}

type EventTab = 'upcoming' | 'going' | 'past' | 'mine';

function EventsModal({ server, channels, canManage, onClose }: { server: Server; channels: Channel[]; events: ServerEvent[]; canManage: boolean; onClose: () => void }) {
  const t = useT();
  const me = myUid();
  const all = useEvents(server.id, true) ?? [];
  const [form, setForm] = useState<ServerEvent | 'new' | null>(null);
  const [tab, setTab] = useState<EventTab>('upcoming');
  if (form)
    return <EventForm server={server} channels={channels} existing={form === 'new' ? null : form} onClose={() => setForm(null)} />;
  const now = Date.now();
  const lists: Record<EventTab, ServerEvent[]> = {
    upcoming: all.filter((e) => e.endAt > now),
    going: all.filter((e) => e.endAt > now && e.interested.includes(me)),
    past: all.filter((e) => e.endAt <= now).reverse(),
    mine: all.filter((e) => e.createdBy === me),
  };
  const shown = lists[tab];
  return (
    <Modal
      open
      onClose={onClose}
      title={t('ev.events')}
      sub={server.name}
      footer={
        canManage ? (
          <Button onClick={() => setForm('new')}>
            <Plus size={16} /> {t('ev.create')}
          </Button>
        ) : undefined
      }
    >
      <div className="seg-tabs" role="tablist">
        {(['upcoming', 'going', 'past', 'mine'] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k)}>
            {t(`ev.tab.${k}` as 'ev.tab.upcoming')}
            {lists[k].length ? <span>{lists[k].length}</span> : null}
          </button>
        ))}
      </div>
      {shown.length ? (
        <ul className={`event-list${tab === 'past' ? ' is-past' : ''}`}>
          {shown.map((e) => (
            <EventCard key={e.id} e={e} server={server} channels={channels} canManage={canManage} onEdit={() => setForm(e)} />
          ))}
        </ul>
      ) : (
        <div className="forum-empty">
          <CalendarDays size={36} aria-hidden />
          <p>{tab === 'upcoming' ? (canManage ? t('ev.noneManage') : t('ev.none')) : t(`ev.empty.${tab}` as 'ev.empty.past')}</p>
        </div>
      )}
    </Modal>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');
const toDateInput = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const toTimeInput = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const DURATIONS = [1, 2, 3, 6, 12, 24];

function EventForm({ server, channels, existing, onClose }: { server: Server; channels: Channel[]; existing: ServerEvent | null; onClose: () => void }) {
  const t = useT();
  const voice = channels.filter((c) => c.type === 'voice');
  const start0 = existing?.startAt ?? Math.ceil((Date.now() + 3600000) / 1800000) * 1800000;
  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [date, setDate] = useState(toDateInput(start0));
  const [time, setTime] = useState(toTimeInput(start0));
  const [hours, setHours] = useState(existing ? Math.max(1, Math.round((existing.endAt - existing.startAt) / 3600000)) : 2);
  const [where, setWhere] = useState<'voice' | 'place'>(existing?.channelId || (!existing && voice.length) ? 'voice' : 'place');
  const [channelId, setChannelId] = useState(existing?.channelId ?? voice[0]?.id ?? '');
  const [place, setPlace] = useState(existing?.place ?? '');
  const [busy, setBusy] = useState(false);
  const startAt = new Date(`${date}T${time}`).getTime();
  const ok = name.trim() && Number.isFinite(startAt) && (where === 'place' ? true : !!channelId);
  const save = async () => {
    setBusy(true);
    const input: EventInput = {
      name,
      description,
      startAt,
      endAt: startAt + hours * 3600000,
      channelId: where === 'voice' ? channelId || null : null,
      place: where === 'place' ? place : '',
    };
    try {
      if (existing) await updateEvent(server.id, existing.id, input, existing.createdBy, existing.interested);
      else await createEvent(server.id, input);
      toast(existing ? t('ev.saved') : t('ev.created'), 'success');
      onClose();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={existing ? t('ev.edit') : t('ev.create')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('c.cancel')}
          </Button>
          <Button disabled={!ok} loading={busy} onClick={save}>
            {existing ? t('c.save') : t('ev.create')}
          </Button>
        </>
      }
    >
      <div className="stack">
        <label className="field">
          <span className="field-label">{t('ev.name')}</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoFocus dir="auto" />
        </label>
        <div className="event-when-row">
          <label className="field">
            <span className="field-label">{t('ev.date')}</span>
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">{t('ev.time')}</span>
            <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">{t('ev.length')}</span>
            <select className="input" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
              {DURATIONS.map((h) => (
                <option key={h} value={h}>
                  {t('poll.hours', { n: h })}
                </option>
              ))}
            </select>
          </label>
        </div>
        <fieldset className="radio-cards">
          <legend className="field-label">{t('ev.where')}</legend>
          <label className={where === 'voice' ? 'radio-card is-on' : 'radio-card'}>
            <input type="radio" name="where" checked={where === 'voice'} onChange={() => setWhere('voice')} disabled={!voice.length} />
            <Volume2 size={20} aria-hidden />
            <span>
              <strong>{t('ev.voice')}</strong>
              <small>{voice.length ? t('ev.voiceSub') : t('ev.noVoice')}</small>
            </span>
          </label>
          <label className={where === 'place' ? 'radio-card is-on' : 'radio-card'}>
            <input type="radio" name="where" checked={where === 'place'} onChange={() => setWhere('place')} />
            <MapPin size={20} aria-hidden />
            <span>
              <strong>{t('ev.place')}</strong>
              <small>{t('ev.placeSub')}</small>
            </span>
          </label>
        </fieldset>
        {where === 'voice' && voice.length ? (
          <select className="input" value={channelId} onChange={(e) => setChannelId(e.target.value)} aria-label={t('ev.voice')}>
            {voice.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        ) : null}
        {where === 'place' ? <input className="input" value={place} onChange={(e) => setPlace(e.target.value)} placeholder={t('ev.placePh')} maxLength={200} aria-label={t('ev.place')} dir="auto" /> : null}
        <TextArea label={t('ev.description')} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} rows={3} dir="auto" />
      </div>
    </Modal>
  );
}

// ---------- welcome screen ----------
const welcomedKey = (sid: string) => `vexo:welcomed:${sid}`;
export function wasWelcomed(sid: string) {
  try {
    return localStorage.getItem(welcomedKey(sid)) === '1';
  } catch {
    return true;
  }
}

export function WelcomeModal({ server, channels, onClose }: { server: Server; channels: Channel[]; onClose: () => void }) {
  const t = useT();
  const w = server.welcome!;
  const close = () => {
    try {
      localStorage.setItem(welcomedKey(server.id), '1');
    } catch {
      /* ignore */
    }
    onClose();
  };
  return (
    <Modal open onClose={close} size="sm" className="welcome-modal">
      <div className="welcome">
        <ServerIcon name={server.name} icon={server.icon} id={server.id} size={72} />
        <h2>{t('wl.title', { name: server.name })}</h2>
        {w.description ? (
          <p className="welcome-desc" dir="auto">
            {w.description}
          </p>
        ) : null}
        {w.channels.length ? (
          <>
            <h3 className="welcome-head">{t('wl.start')}</h3>
            <ul className="welcome-channels">
              {w.channels.map((c) => {
                const ch = channels.find((x) => x.id === c.id);
                if (!ch) return null;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      className="welcome-channel"
                      onClick={() => {
                        close();
                        navigate(`/channels/${server.id}/${c.id}`);
                      }}
                    >
                      <span className="welcome-emoji" aria-hidden>
                        {c.emoji || '💬'}
                      </span>
                      <span className="welcome-text">
                        <strong>#{ch.name}</strong>
                        {c.text ? <small dir="auto">{c.text}</small> : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        ) : null}
        <Button onClick={close}>{t('wl.explore')}</Button>
      </div>
    </Modal>
  );
}

export function WelcomeSettings({ server, channels }: { server: Server; channels: Channel[] }) {
  const t = useT();
  const text = channels.filter((c) => c.type !== 'voice');
  const [w, setW] = useState<Welcome>(() => server.welcome ?? { enabled: false, description: '', channels: [] });
  const [busy, setBusy] = useState(false);
  const dirty = useMemo(() => JSON.stringify(w) !== JSON.stringify(server.welcome ?? { enabled: false, description: '', channels: [] }), [w, server.welcome]);
  const setRow = (i: number, patch: Partial<Welcome['channels'][number]>) => setW((x) => ({ ...x, channels: x.channels.map((c, j) => (j === i ? { ...c, ...patch } : c)) }));
  return (
    <section>
      <h2 className="settings-title">{t('wl.settings')}</h2>
      <p className="muted">{t('wl.settingsSub')}</p>
      <div className="settings-switches">
        <Switch checked={w.enabled} onChange={(v) => setW((x) => ({ ...x, enabled: v }))} label={t('wl.enable')} />
      </div>
      <TextArea label={t('wl.description')} value={w.description} onChange={(e) => setW((x) => ({ ...x, description: e.target.value }))} maxLength={600} rows={3} dir="auto" />
      <div className="field">
        <span className="field-label">{t('wl.channels')}</span>
        <ul className="welcome-edit">
          {w.channels.map((c, i) => (
            <li key={i}>
              <input className="input welcome-edit-emoji" value={c.emoji} maxLength={8} onChange={(e) => setRow(i, { emoji: e.target.value })} aria-label={t('wl.emoji')} placeholder="💬" />
              <select className="input" value={c.id} onChange={(e) => setRow(i, { id: e.target.value })} aria-label={t('wl.channel')}>
                {text.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    #{ch.name}
                  </option>
                ))}
              </select>
              <input className="input" value={c.text} maxLength={80} onChange={(e) => setRow(i, { text: e.target.value })} placeholder={t('wl.channelText')} aria-label={t('wl.channelText')} dir="auto" />
              <button type="button" className="icon-btn icon-btn-sm" aria-label={t('c.remove')} onClick={() => setW((x) => ({ ...x, channels: x.channels.filter((_, j) => j !== i) }))}>
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
        {w.channels.length < 5 && text.length ? (
          <button type="button" className="link-btn" onClick={() => setW((x) => ({ ...x, channels: [...x.channels, { id: text[0].id, emoji: '', text: '' }] }))}>
            <Plus size={15} /> {t('wl.addChannel')}
          </button>
        ) : null}
      </div>
      <div className="welcome-save">
        <Button
          disabled={!dirty}
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await updateServer(server.id, { welcome: { ...w, description: w.description.trim(), channels: w.channels.slice(0, 5) } });
              toast(t('wl.saved'), 'success');
            } catch (e) {
              toastError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          {t('c.save')}
        </Button>
      </div>
    </section>
  );
}
