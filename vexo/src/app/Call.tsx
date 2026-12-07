import { collection, query } from 'firebase/firestore';
import { WatchPanel } from './Watch';
import {
  HeadphoneOff,
  Headphones,
  Maximize2,
  Mic,
  MicOff,
  MonitorUp,
  Phone,
  PhoneOff,
  ScreenShareOff,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Avatar } from '../components/Avatar';
import { Tip, toast } from '../components/ui';
import { useDms, useUser, useUsers } from '../data/hooks';
import { useLiveQuery } from '../data/live';
import { myUid, useMe } from '../data/session';
import type { DmChannel, UserProfile } from '../data/types';
import { db } from '../firebase';
import {
  call$,
  canShareScreen,
  declineDmCall,
  flipCamera,
  joinRoom,
  leaveRoom,
  livePeers,
  peerFrom,
  setDeafened,
  setMuted,
  setScreen,
  setVideo,
  startDmCall,
  useCall,
  voiceRoom,
  dmRoom,
  type JoinError,
  type PeerInfo,
  type Room,
} from '../lib/call';
import { useT, t as tr } from '../lib/i18n';
import { isNative } from '../lib/native';
import { navigate } from '../lib/router';
import { haptic } from '../lib/haptics';
import { RemoteTileButton } from './RemoteControl';
import { remoteView$ } from '../lib/remote';

/** Who is in a room right now (also when you are not in it). */
export function useRoomPeers(basePath: string | null) {
  const list = useLiveQuery(basePath ? `peers:${basePath}` : null, () => query(collection(db, basePath!, 'peers')), (id, d) => peerFrom(id, d));
  return useMemo(() => (list ? livePeers(list) : undefined), [list]);
}

function joinFailed(err: JoinError | null) {
  if (err === 'unsupported') toast(tr('call.unsupported'), 'error');
}

// ---------- audio ----------
function RemoteAudio({ stream, muted }: { stream: MediaStream; muted: boolean }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // The voice can arrive after the video on the same stream: start playing again when it does.
    const start = () => {
      if (el.srcObject !== stream) el.srcObject = stream;
      el.play().catch(() => {});
    };
    start();
    stream.addEventListener('addtrack', start);
    const tracks = stream.getAudioTracks();
    tracks.forEach((t) => t.addEventListener('unmute', start));
    // A browser that blocked playing on its own plays at the next tap.
    const onTap = () => el.paused && start();
    window.addEventListener('pointerdown', onTap);
    return () => {
      stream.removeEventListener('addtrack', start);
      tracks.forEach((t) => t.removeEventListener('unmute', start));
      window.removeEventListener('pointerdown', onTap);
    };
  }, [stream]);
  return <audio ref={ref} autoPlay muted={muted} />;
}

/** Plays everyone's voice, wherever you are in Vexo. */
export function CallAudio() {
  const streams = useCall((s) => s.streams);
  const deaf = useCall((s) => s.deafened);
  return (
    <div className="call-audio" aria-hidden>
      {Object.entries(streams).map(([uid, s]) => (
        <RemoteAudio key={uid} stream={s} muted={deaf} />
      ))}
    </div>
  );
}

// ---------- tiles ----------
// A remote camera track can be temporarily muted while ICE/decoding starts.
// Do not hide the video tile during that short transition; the track's readyState
// is the reliable signal that a video sender exists.
const liveVideo = (s: MediaStream | null | undefined) => !!s?.getVideoTracks().some((t) => t.readyState === 'live');

function VideoView({ stream, mirror, contain }: { stream: MediaStream; mirror?: boolean; contain?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && el.srcObject !== stream) el.srcObject = stream;
    el?.play().catch(() => {});
  }, [stream]);
  return <video ref={ref} className={['tile-video', mirror && 'is-mirror', contain && 'is-contain'].filter(Boolean).join(' ')} autoPlay playsInline muted />;
}

interface TileData {
  uid: string;
  user: UserProfile | null | undefined;
  stream: MediaStream | null;
  muted: boolean;
  deafened: boolean;
  video: boolean;
  screen: boolean;
  self: boolean;
  speaking: boolean;
  link?: RTCPeerConnectionState;
}

function Tile({ d, focused, onFocus }: { d: TileData; focused?: boolean; onFocus?: () => void }) {
  const t = useT();
  const showVideo = (d.video || d.screen) && liveVideo(d.stream);
  const connecting = !d.self && d.link !== 'connected';
  return (
    <div
      className={['tile', d.speaking && 'is-speaking', showVideo && 'has-video', focused && 'is-focused', d.screen && 'is-screen'].filter(Boolean).join(' ')}
      role={onFocus ? 'button' : undefined}
      tabIndex={onFocus ? 0 : undefined}
      onClick={onFocus}
      onKeyDown={(e) => {
        if (onFocus && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onFocus();
        }
      }}
      aria-label={d.user?.displayName}
    >
      {showVideo && d.stream ? (
        <VideoView stream={d.stream} mirror={d.self && !d.screen} contain={d.screen} />
      ) : (
        <div className="tile-face">
          <Avatar user={d.user} size={focused ? 96 : 64} noFrame />
        </div>
      )}
      <div className="tile-label">
        {d.muted || d.deafened ? <MicOff size={14} aria-label={t('call.muted')} /> : null}
        {d.deafened ? <HeadphoneOff size={14} aria-label={t('call.deafened')} /> : null}
        <span className="tile-name">{d.user?.displayName ?? '…'}</span>
        {d.screen ? <span className="tile-tag">{t('call.screenTag')}</span> : null}
      </div>
      {connecting ? <span className="tile-connecting">{t('call.connecting')}</span> : null}
      {d.screen && !d.self && showVideo ? <RemoteTileButton uid={d.uid} onOpen={() => remoteView$.set(true)} /> : null}
    </div>
  );
}

// ---------- controls ----------
function RoundButton({ label, active, danger, onClick, children, big }: { label: string; active?: boolean; danger?: boolean; onClick: () => void; children: ReactNode; big?: boolean }) {
  return (
    <Tip label={label}>
      <button
        type="button"
        className={['call-btn', active && 'is-on', danger && 'is-danger', big && 'is-big'].filter(Boolean).join(' ')}
        aria-label={label}
        aria-pressed={danger ? undefined : !!active}
        onClick={onClick}
      >
        {children}
      </button>
    </Tip>
  );
}

function Controls() {
  const t = useT();
  const s = useCall();
  const phone = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  return (
    <div className="call-controls" role="toolbar" aria-label={t('call.controls')}>
      <RoundButton label={s.noMic ? t('call.noMic') : s.muted ? t('call.unmute') : t('call.mute')} active={!s.muted && !s.noMic} onClick={() => void setMuted(s.noMic ? false : !s.muted).then((ok) => !ok && s.noMic && toast(t('call.noMicHelp'), 'info'))}>
        {s.muted || s.noMic ? <MicOff size={22} /> : <Mic size={22} />}
      </RoundButton>
      <RoundButton
        label={s.video ? t('call.cameraOff') : t('call.cameraOn')}
        active={s.video}
        onClick={async () => {
          if (!(await setVideo(!s.video))) toast(t('call.noCamera'), 'error');
        }}
      >
        {s.video ? <Video size={22} /> : <VideoOff size={22} />}
      </RoundButton>
      {s.video && phone ? (
        <RoundButton label={t('call.flip')} onClick={flipCamera}>
          <SwitchCamera size={22} />
        </RoundButton>
      ) : null}
      {canShareScreen() && !phone ? (
        <RoundButton label={s.screen ? t('call.stopShare') : t('call.share')} active={s.screen} onClick={() => setScreen(!s.screen)}>
          {s.screen ? <ScreenShareOff size={22} /> : <MonitorUp size={22} />}
        </RoundButton>
      ) : null}
      <RoundButton label={s.deafened ? t('call.undeafen') : t('call.deafen')} active={!s.deafened} onClick={() => setDeafened(!s.deafened)}>
        {s.deafened ? <HeadphoneOff size={22} /> : <Headphones size={22} />}
      </RoundButton>
      <RoundButton
        label={t('call.leave')}
        danger
        onClick={() => {
          haptic('press');
          leaveRoom();
        }}
      >
        <PhoneOff size={22} />
      </RoundButton>
    </div>
  );
}

// ---------- stage ----------
function useTiles(): TileData[] {
  const s = useCall();
  const me = useMe();
  const uids = Object.keys(s.peers).sort((a, b) => s.peers[a].joinedAt - s.peers[b].joinedAt);
  const users = useUsers(uids);
  const mine: TileData = {
    uid: me?.id ?? myUid(),
    user: me,
    stream: s.local,
    muted: s.muted || s.noMic,
    deafened: s.deafened,
    video: s.video,
    screen: s.screen,
    self: true,
    speaking: !!s.speaking[myUid()],
  };
  return [
    mine,
    ...uids.map((uid) => {
      const p = s.peers[uid];
      return {
        uid,
        user: users[`users/${uid}`],
        stream: s.streams[uid] ?? null,
        muted: p.muted,
        deafened: p.deafened,
        video: p.video,
        screen: p.screen,
        self: false,
        speaking: !!s.speaking[uid],
        link: s.links[uid] ?? 'new',
      };
    }),
  ];
}

/** The people in the call you are in: video or avatars, with the controls. */
function LiveStage({ ringing }: { ringing?: string }) {
  const t = useT();
  const tiles = useTiles();
  useCall((s) => s.tick);
  const [focus, setFocus] = useState<string | null>(null);
  const sharer = tiles.find((x) => x.screen && !x.self)?.uid ?? null;
  const focused = tiles.find((x) => x.uid === (focus ?? sharer)) ?? null;
  const rest = focused ? tiles.filter((x) => x !== focused) : tiles;
  // Nobody on camera or sharing: a voice room of faces, with a wave that moves while someone talks.
  const audio = !tiles.some((x) => (x.video || x.screen) && liveVideo(x.stream));
  const talking = tiles.some((x) => x.speaking && !x.muted);
  return (
    <div className={['stage', focused && 'has-focus', audio && 'is-audio'].filter(Boolean).join(' ')} data-count={tiles.length}>
      {ringing ? (
        <p className="stage-status" role="status">
          <span className="ring-dot" aria-hidden />
          {ringing}
        </p>
      ) : null}
      {focused ? (
        <div className="stage-focus">
          <Tile d={focused} focused onFocus={() => setFocus(focus ? null : focused.uid)} />
          {focus ? (
            <button type="button" className="stage-unfocus" onClick={() => setFocus(null)} aria-label={t('call.grid')}>
              <Maximize2 size={16} />
            </button>
          ) : null}
        </div>
      ) : null}
      <div className={['stage-grid', focused && 'is-strip'].filter(Boolean).join(' ')}>
        {rest.map((d) => (
          <Tile key={d.uid} d={d} onFocus={() => setFocus(d.uid)} />
        ))}
      </div>
      {audio ? (
        <div className={talking ? 'stage-wave is-on' : 'stage-wave'} aria-hidden>
          {Array.from({ length: 52 }, (_, i) => (
            <i key={i} style={{ '--k': i } as CSSProperties} />
          ))}
        </div>
      ) : null}
      <Controls />
    </div>
  );
}

// ---------- DMs ----------
export function DmCallButtons({ dm, title }: { dm: DmChannel; title: string }) {
  const t = useT();
  const here = useCall((s) => s.room?.basePath === `dms/${dm.id}`);
  if (here) return null;
  const start = async (video: boolean) => {
    haptic('press');
    joinFailed(await startDmCall(dm.id, title, video));
  };
  return (
    <>
      <Tip label={t('call.voice')}>
        <button type="button" className="icon-btn" aria-label={t('call.voice')} onClick={() => start(false)}>
          <Phone size={20} />
        </button>
      </Tip>
      <Tip label={t('call.video')}>
        <button type="button" className="icon-btn" aria-label={t('call.video')} onClick={() => start(true)}>
          <Video size={20} />
        </button>
      </Tip>
    </>
  );
}

const RING_MS = 45000;

/** Above a DM's messages: the call you are in, or a call you can join. */
export function DmCallArea({ dm, title }: { dm: DmChannel; title: string }) {
  const t = useT();
  const base = `dms/${dm.id}`;
  const here = useCall((s) => s.room?.basePath === base);
  const alone = useCall((s) => s.room?.basePath === base && Object.keys(s.peers).length === 0);
  const peers = useRoomPeers(dm.call || here ? base : null);
  const me = myUid();

  // Calling someone: give up after a while without an answer, or when they decline.
  const wasAnswered = useRef(false);
  const rang = useRef(false);
  useEffect(() => {
    if (!here) {
      wasAnswered.current = false;
      rang.current = false;
    } else if (!alone) wasAnswered.current = true;
    if (here && dm.call) rang.current = true;
  }, [here, alone, dm.call]);
  useEffect(() => {
    if (!here || !alone || wasAnswered.current) return;
    if (!dm.call) {
      // The ring is written just after joining; only its removal means a decline.
      if (!rang.current) return;
      leaveRoom();
      toast(t('call.declined'), 'info');
      return;
    }
    const id = setTimeout(() => {
      if (call$.get().room?.basePath === base && Object.keys(call$.get().peers).length === 0) {
        leaveRoom();
        toast(t('call.noAnswer'), 'info');
      }
    }, RING_MS);
    return () => clearTimeout(id);
  }, [here, alone, dm.call, base, t]);

  if (here) return <LiveStage ringing={alone && !wasAnswered.current ? t('call.calling') : undefined} />;
  const others = (peers ?? []).filter((p) => p.uid !== me);
  if (!dm.call || !others.length) return null;
  return (
    <div className="call-join" role="status">
      <span className="call-join-dot" aria-hidden />
      <span className="call-join-text">{t('call.ongoing', { n: others.length })}</span>
      <div className="call-join-faces">
        {others.slice(0, 4).map((p) => (
          <FaceOf key={p.uid} uid={p.uid} />
        ))}
      </div>
      <button type="button" className="call-pill is-accept" onClick={async () => joinFailed(await joinRoom(dmRoom(dm.id, title)))}>
        <Phone size={16} /> {t('call.join')}
      </button>
    </div>
  );
}

function FaceOf({ uid, size = 24 }: { uid: string; size?: number }) {
  const u = useUser(uid);
  return <Avatar user={u} size={size} noFrame />;
}

// ---------- ringing ----------
let ringCtx: AudioContext | null = null;
function useRingtone(on: boolean) {
  useEffect(() => {
    if (!on) return;
    let stop = false;
    const play = () => {
      if (stop) return;
      try {
        ringCtx ??= new AudioContext();
        const now = ringCtx.currentTime;
        for (const [i, f] of [660, 880, 660, 880].entries()) {
          const o = ringCtx.createOscillator();
          const g = ringCtx.createGain();
          o.type = 'sine';
          o.frequency.value = f;
          const t0 = now + i * 0.16;
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(0.09, t0 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.15);
          o.connect(g).connect(ringCtx.destination);
          o.start(t0);
          o.stop(t0 + 0.16);
        }
      } catch {
        /* no audio */
      }
      if (isNative) haptic('warn');
      else if ('vibrate' in navigator) navigator.vibrate?.([300, 200, 300]);
    };
    play();
    const id = setInterval(play, 2200);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [on]);
}

/** Incoming calls, wherever you are in Vexo. */
export function IncomingCalls() {
  const t = useT();
  const dms = useDms();
  const me = myUid();
  const room = useCall((s) => s.room?.basePath ?? null);
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());
  const firstSeen = useRef(new Map<string, number>());
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 5000);
    return () => clearInterval(id);
  }, []);
  const now = Date.now();
  const ringing = (dms ?? []).filter((d) => {
    if (!d.call || d.call.by === me || room === `dms/${d.id}`) return false;
    const key = `${d.id}:${d.call.at}`;
    if (dismissed.has(key)) return false;
    if (!firstSeen.current.has(key)) {
      // Calls that started long before we saw them (an old call left open) don't ring.
      if (Math.abs(now - d.call.at) > 2 * RING_MS) return false;
      firstSeen.current.set(key, now);
    }
    return now - firstSeen.current.get(key)! < RING_MS;
  });
  const top = ringing[0];
  useRingtone(!!top);
  if (!top) return null;
  return <IncomingCard key={top.id} dm={top} onClose={() => setDismissed((s) => new Set(s).add(`${top.id}:${top.call!.at}`))} t={t} />;
}

function IncomingCard({ dm, onClose, t }: { dm: DmChannel; onClose: () => void; t: ReturnType<typeof useT> }) {
  const caller = useUser(dm.call!.by);
  const name = dm.type === 'group' ? dm.name || caller?.displayName || '…' : caller?.displayName ?? '…';
  const answer = async (video: boolean) => {
    haptic('press');
    onClose();
    navigate(`/channels/@me/${dm.id}`);
    joinFailed(await joinRoom(dmRoom(dm.id, name), { video }));
  };
  return (
    <div className="incoming" role="alertdialog" aria-label={t('call.incoming', { name })}>
      <div className="incoming-face">
        <span className="incoming-pulse" aria-hidden />
        <Avatar user={caller} size={isNative ? 96 : 72} noFrame />
      </div>
      <div className="incoming-text">
        <strong>{name}</strong>
        <span>{dm.call!.video ? t('call.incomingVideo') : t('call.incomingVoice')}</span>
      </div>
      <div className="incoming-actions">
        <button
          type="button"
          className="call-round is-decline"
          aria-label={t('call.decline')}
          onClick={() => {
            onClose();
            declineDmCall(dm.id, dm.type === 'dm');
          }}
        >
          <PhoneOff size={24} />
        </button>
        {dm.call!.video ? (
          <button type="button" className="call-round is-accept" aria-label={t('call.acceptVideo')} onClick={() => answer(true)}>
            <Video size={24} />
          </button>
        ) : null}
        <button type="button" className="call-round is-accept" aria-label={t('call.accept')} onClick={() => answer(false)}>
          <Phone size={24} />
        </button>
      </div>
    </div>
  );
}

// ---------- voice channels ----------
export function VoiceChannelStage({ serverId, channelId, title, blocked }: { serverId: string; channelId: string; title: string; blocked?: string | null }) {
  const t = useT();
  const room = voiceRoom(serverId, channelId, title);
  const here = useCall((s) => s.room?.basePath === room.basePath);
  const peers = useRoomPeers(here ? null : room.basePath);
  if (here)
    return (
      <div className="voice-live">
        <RoomTop title={title} />
        <WatchPanel serverId={serverId} channelId={channelId} />
        <LiveStage />
      </div>
    );
  return (
    <div className="voice-lobby">
      <span className="voice-lobby-icon" aria-hidden>
        <Volume2 size={34} />
      </span>
      <h2>{title}</h2>
      <p>{peers?.length ? t('call.inChannel', { n: peers.length }) : t('call.emptyChannel')}</p>
      {peers?.length ? (
        <div className="voice-lobby-faces">
          {peers.slice(0, 8).map((p) => (
            <FaceOf key={p.uid} uid={p.uid} size={40} />
          ))}
        </div>
      ) : null}
      {blocked ? <p className="voice-blocked">{blocked}</p> : null}
      <div className="voice-lobby-actions" hidden={!!blocked}>
        <button type="button" className="call-pill is-accept is-big" onClick={async () => joinFailed(await joinRoom(room))}>
          <Mic size={18} /> {t('call.joinVoice')}
        </button>
        <button type="button" className="call-pill is-big" onClick={async () => joinFailed(await joinRoom(room, { video: true }))}>
          <Video size={18} /> {t('call.joinVideo')}
        </button>
      </div>
    </div>
  );
}

/** Over a voice room you are in: its name, how many are here, and Leave. */
function RoomTop({ title }: { title: string }) {
  const t = useT();
  const n = useCall((s) => 1 + Object.keys(s.peers).length);
  return (
    <div className="voice-top">
      <span className="voice-top-text">
        <b>{title.split(' / ')[0]}</b>
        <small>
          <span className="voice-top-dot" aria-hidden /> {t('call.inRoom', { n })}
        </small>
      </span>
      <button
        type="button"
        className="voice-leave"
        onClick={() => {
          haptic('press');
          leaveRoom();
        }}
      >
        {t('call.leave')}
      </button>
    </div>
  );
}

/** Under a voice channel in the sidebar: who is connected. */
export function VoiceChannelPeople({ basePath }: { basePath: string }) {
  const peers = useRoomPeers(basePath);
  const users = useUsers((peers ?? []).map((p) => p.uid));
  const here = useCall((s) => s.room?.basePath === basePath);
  const speaking = useCall((s) => (here ? s.speaking : null));
  if (!peers?.length) return null;
  return (
    <ul className="voice-people">
      {peers.map((p: PeerInfo) => {
        const u = users[`users/${p.uid}`];
        return (
          <li key={p.uid} className={['voice-person', speaking?.[p.uid] && 'is-speaking'].filter(Boolean).join(' ')}>
            <Avatar user={u} size={22} noFrame />
            <span className="voice-person-name">{u?.displayName ?? '…'}</span>
            {p.video ? <Video size={13} aria-hidden /> : null}
            {p.screen ? <MonitorUp size={13} aria-hidden /> : null}
            {p.muted || p.deafened ? <MicOff size={13} aria-hidden /> : null}
            {p.deafened ? <HeadphoneOff size={13} aria-hidden /> : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Above your name in the sidebar while you are in a call. */
export function VoiceBar() {
  const t = useT();
  const s = useCall();
  if (!s.room) return null;
  const room: Room = s.room;
  const live = s.phase === 'live';
  const connected = live && Object.values(s.links).some((l) => l === 'connected');
  const status = !live ? t('call.connecting') : Object.keys(s.peers).length && !connected ? t('call.connecting') : t('call.connected');
  return (
    <div className="voice-bar">
      <button type="button" className="voice-bar-info" onClick={() => navigate(room.url)}>
        <span className={['voice-bar-status', connected || (live && !Object.keys(s.peers).length) ? 'is-ok' : ''].join(' ')}>{status}</span>
        <span className="voice-bar-room">{room.title}</span>
      </button>
      <div className="voice-bar-tools">
        <button type="button" className="icon-btn icon-btn-sm" aria-label={s.muted ? t('call.unmute') : t('call.mute')} aria-pressed={s.muted} onClick={() => setMuted(!s.muted)}>
          {s.muted || s.noMic ? <MicOff size={18} /> : <Mic size={18} />}
        </button>
        <button type="button" className="icon-btn icon-btn-sm" aria-label={s.deafened ? t('call.undeafen') : t('call.deafen')} aria-pressed={s.deafened} onClick={() => setDeafened(!s.deafened)}>
          {s.deafened ? <HeadphoneOff size={18} /> : <Headphones size={18} />}
        </button>
        <button type="button" className="icon-btn icon-btn-sm voice-bar-leave" aria-label={t('call.leave')} onClick={() => leaveRoom()}>
          <PhoneOff size={18} />
        </button>
      </div>
    </div>
  );
}
