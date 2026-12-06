// Lives: go live with your camera, others watch full screen, comment and send gifts.
// The video goes straight from the host's device to each viewer (the call engine, in "watch"
// mode for viewers), so it is free and suits small audiences.
import { addDoc, collection, doc, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { Eye, Flag, Radio, SendHorizontal, X } from 'lucide-react';
import { openReport } from '../components/Report';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { GiftButton, GiftCard } from '../components/Gifts';
import { Button, Modal, Portal, toast, toastError } from '../components/ui';
import { sendMessage } from '../data/api';
import { useUser } from '../data/hooks';
import { toMessage } from '../data/models';
import { myUid } from '../data/session';
import { liveTarget, type Message } from '../data/types';
import { db } from '../firebase';
import { joinRoom, leaveRoom, useCall, type Room } from '../lib/call';
import { useT } from '../lib/i18n';
import { createStore } from '../lib/store';

export interface Live {
  id: string;
  host: string;
  title: string;
  on: boolean;
  startedAt: number;
}
const toLive = (id: string, d: Record<string, unknown>): Live => ({
  id,
  host: String(d.host ?? ''),
  title: String(d.title ?? ''),
  on: d.on === true,
  startedAt: (d.startedAt as { toMillis?: () => number })?.toMillis?.() ?? Date.now(),
});

const open$ = createStore<Live | null>(null);
const liveRoom = (l: Live): Room => ({ basePath: `lives/${l.id}`, kind: 'live', serverId: null, id: l.id, title: l.title, url: '/channels/@me/lives', host: l.host });

export async function watchLive(l: Live) {
  open$.set(l);
  if (l.host !== myUid()) await joinRoom(liveRoom(l), { watch: true });
}

export async function goLive(title: string) {
  const ref = await addDoc(collection(db, 'lives'), { host: myUid(), title: title.trim().slice(0, 80), on: true, startedAt: serverTimestamp() });
  const l: Live = { id: ref.id, host: myUid(), title, on: true, startedAt: Date.now() };
  const err = await joinRoom(liveRoom(l), { video: true });
  if (err) {
    await updateDoc(ref, { on: false, endedAt: serverTimestamp() }).catch(() => {});
    throw new Error(err);
  }
  open$.set(l);
}

async function closeLive(l: Live) {
  open$.set(null);
  await leaveRoom();
  if (l.host === myUid()) await updateDoc(doc(db, 'lives', l.id), { on: false, endedAt: serverTimestamp() }).catch(() => {});
}

function useLives() {
  const [list, setList] = useState<Live[] | null>(null);
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'lives'), where('on', '==', true)),
        (qs) => setList(qs.docs.map((d) => toLive(d.id, d.data())).sort((a, b) => b.startedAt - a.startedAt)),
        () => setList([]),
      ),
    [],
  );
  return list;
}

function LiveCard({ l }: { l: Live }) {
  const host = useUser(l.host);
  return (
    <li>
      <button type="button" className="live-card" onClick={() => void watchLive(l)}>
        <Avatar user={host} size={56} />
        <span className="live-card-text">
          <strong dir="auto">{l.title || host?.displayName}</strong>
          <span>{host?.displayName}</span>
        </span>
        <span className="live-pill">LIVE</span>
      </button>
    </li>
  );
}

/** The list of lives going on now, and "Go live". */
export function LivesPage() {
  const t = useT();
  const lives = useLives();
  const [asking, setAsking] = useState(false);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="phone-page lives-page">
      <div className="page-head">
        <h1>{t('live.title')}</h1>
        <Button onClick={() => setAsking(true)}>
          <Radio size={16} aria-hidden /> {t('live.go')}
        </Button>
      </div>
      {lives === null ? null : lives.length === 0 ? (
        <p className="page-empty">{t('live.none')}</p>
      ) : (
        <ul className="live-list">
          {lives.map((l) => (
            <LiveCard key={l.id} l={l} />
          ))}
        </ul>
      )}
      {asking ? (
        <Modal
          open
          onClose={() => setAsking(false)}
          title={t('live.go')}
          sub={t('live.goSub')}
          size="sm"
          footer={
            <Button
              loading={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await goLive(title);
                  setAsking(false);
                } catch (e) {
                  if ((e as Error).message === 'unsupported') toast(t('call.unsupported'), 'error');
                  else toastError(e);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t('live.start')}
            </Button>
          }
        >
          <input className="input" placeholder={t('live.titlePh')} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} dir="auto" />
        </Modal>
      ) : null}
    </div>
  );
}

function LiveVideo({ stream, mirror }: { stream: MediaStream | null | undefined; mirror?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v || !stream) return;
    v.srcObject = stream;
    v.muted = true; // the voice plays through the call's audio
    v.play().catch(() => {});
    const again = () => v.play().catch(() => {});
    stream.addEventListener('addtrack', again);
    return () => stream.removeEventListener('addtrack', again);
  }, [stream]);
  return <video ref={ref} className={mirror ? 'live-video is-mirror' : 'live-video'} autoPlay playsInline muted />;
}

function useComments(liveId: string) {
  const [list, setList] = useState<Message[]>([]);
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'lives', liveId, 'messages'), orderBy('createdAt', 'desc'), limit(30)),
        (qs) => setList(qs.docs.map((d) => toMessage(d.id, d.data())).reverse()),
        () => {},
      ),
    [liveId],
  );
  return list;
}

function Comment({ m }: { m: Message }) {
  const u = useUser(m.authorId);
  if (m.gift) return <GiftCard msg={m} />;
  return (
    <li className="live-comment">
      <strong>{u?.displayName ?? '…'}</strong> <span dir="auto">{m.content}</span>
    </li>
  );
}

/** Full screen: the host's video, viewers, comments and gifts. */
export function LiveHost() {
  const l = open$.use();
  const t = useT();
  const local = useCall((s) => s.local);
  const streams = useCall((s) => s.streams);
  const peers = useCall((s) => s.peers);
  const host = useUser(l?.host ?? null);
  const comments = useComments(l?.id ?? '_');
  const [text, setText] = useState('');
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [comments.length]);
  // The host ended it: viewers leave.
  useEffect(() => {
    if (!l) return;
    return onSnapshot(doc(db, 'lives', l.id), (s) => {
      if (s.exists() && s.get('on') === false && l.host !== myUid()) {
        toast(t('live.ended'), 'info');
        void closeLive(l);
      }
    });
  }, [l?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!l) return null;
  const mine = l.host === myUid();
  const stream = mine ? local : streams[l.host];
  const watching = mine ? Object.keys(peers).length : Object.keys(peers).length;
  const send = async () => {
    const c = text.trim();
    if (!c) return;
    setText('');
    try {
      await sendMessage(liveTarget(l.id), { content: c });
    } catch (e) {
      toastError(e);
    }
  };
  return (
    <Portal>
      <div className="live-view" role="dialog" aria-label={l.title || t('live.title')}>
        {stream ? <LiveVideo stream={stream} mirror={mine} /> : <div className="live-wait">{t('live.connecting')}</div>}
        <div className="live-top">
          <Avatar user={host} size={36} />
          <span className="live-who">
            <strong>{host?.displayName}</strong>
            <span dir="auto">{l.title}</span>
          </span>
          <span className="live-pill">LIVE</span>
          <span className="live-count">
            <Eye size={14} aria-hidden /> {mine ? watching : Math.max(1, watching)}
          </span>
          {!mine ? (
            <button type="button" className="live-close" aria-label={t('rp.report')} onClick={() => openReport({ kind: 'live', target: l.id, owner: l.host })}>
              <Flag size={18} />
            </button>
          ) : null}
          <button type="button" className="live-close" aria-label={mine ? t('live.end') : t('c.close')} onClick={() => void closeLive(l)}>
            <X size={22} />
          </button>
        </div>
        <div className="live-bottom">
          <ul className="live-comments" ref={list}>
            {comments.map((m) => (
              <Comment key={m.id} m={m} />
            ))}
          </ul>
          <div className="live-send">
            <input className="input" placeholder={t('live.say')} value={text} maxLength={300} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void send()} dir="auto" />
            <button type="button" className="composer-send" aria-label={t('msg.send')} onClick={() => void send()}>
              <SendHorizontal size={18} className="flip-rtl" />
            </button>
            {!mine ? <GiftButton target={liveTarget(l.id)} to={l.host} className="live-gift" /> : null}
          </div>
        </div>
      </div>
    </Portal>
  );
}
