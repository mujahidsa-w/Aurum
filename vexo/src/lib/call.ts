import { addDoc, collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, type Unsubscribe } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { PUSH_URL } from './push';
import { createStore } from './store';
import { toMillis } from './time';

/**
 * Voice and video calls: every pair of people in a room connects directly (WebRTC).
 * Firestore carries who is in the room ({room}/peers/{uid}) and the handshake between
 * two of them ({room}/signals). A room is a DM (dms/{id}) or a voice channel
 * (servers/{sid}/channels/{cid}).
 */
export interface Room {
  basePath: string;
  kind: 'dm' | 'voice' | 'live';
  serverId: string | null;
  /** Lives: who streams. Viewers connect to them only, and send nothing. */
  host?: string;
  id: string; // dm id or channel id
  title: string;
  url: string;
}

export interface PeerInfo {
  uid: string;
  session: string;
  muted: boolean;
  deafened: boolean;
  video: boolean;
  screen: boolean;
  at: number;
  joinedAt: number;
}

export interface CallState {
  room: Room | null;
  phase: 'idle' | 'joining' | 'live';
  muted: boolean;
  deafened: boolean;
  video: boolean;
  screen: boolean;
  noMic: boolean;
  local: MediaStream | null;
  /** Everyone else in the room right now (from Firestore), by uid. */
  peers: Record<string, PeerInfo>;
  /** Their audio/video, once connected. */
  streams: Record<string, MediaStream>;
  links: Record<string, RTCPeerConnectionState>;
  speaking: Record<string, boolean>;
  joinedAt: number;
  /** Bumped when a remote track starts or stops, so video tiles re-check. */
  tick: number;
}

const IDLE: CallState = {
  room: null,
  phase: 'idle',
  muted: false,
  deafened: false,
  video: false,
  screen: false,
  noMic: false,
  local: null,
  peers: {},
  streams: {},
  links: {},
  speaking: {},
  joinedAt: 0,
  tick: 0,
};
export const call$ = createStore<CallState>(IDLE);
export const useCall = <S = CallState>(sel?: (s: CallState) => S) => call$.use(sel);
const patch = (p: Partial<CallState> | ((s: CallState) => Partial<CallState>)) => call$.set((s) => ({ ...s, ...(typeof p === 'function' ? p(s) : p) }));

const STALE_MS = 45000;
const HEARTBEAT_MS = 15000;

export function peerFrom(id: string, d: Record<string, unknown>): PeerInfo {
  return {
    uid: typeof d.uid === 'string' ? d.uid : id,
    session: typeof d.session === 'string' ? d.session : '',
    muted: d.muted === true,
    deafened: d.deafened === true,
    video: d.video === true,
    screen: d.screen === true,
    at: toMillis(d.at),
    joinedAt: toMillis(d.joinedAt),
  };
}

/** People whose heartbeat is recent, relative to the newest one (device clocks can be wrong). */
export function livePeers(list: PeerInfo[]) {
  const newest = Math.max(0, ...list.map((p) => p.at || Date.now()));
  return list.filter((p) => !p.at || newest - p.at < STALE_MS);
}

// ---------- connection servers ----------
const STUN: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
let ice: { servers: RTCIceServer[]; until: number } | null = null;
async function iceServers(): Promise<RTCIceServer[]> {
  if (ice && ice.until > Date.now()) return ice.servers;
  let servers = STUN;
  // A relay (TURN) helps when both sides are behind strict mobile networks; the push sender hands one out if set up.
  if (PUSH_URL && auth.currentUser) {
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch(`${PUSH_URL}/turn`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const body = (await res.json()) as { iceServers?: RTCIceServer[] };
        if (body.iceServers?.length) servers = [...STUN, ...body.iceServers];
      }
    } catch {
      /* direct connections only */
    }
  }
  ice = { servers, until: Date.now() + 6 * 3600000 };
  return servers;
}

// ---------- remote control channel ----------
let ctlHandler: ((uid: string, data: string) => void) | null = null;
let ctlGone: ((uid: string) => void) | null = null;
/** Messages for screen control, and who left. */
export function onControlChannel(onMessage: (uid: string, data: string) => void, onGone: (uid: string) => void) {
  ctlHandler = onMessage;
  ctlGone = onGone;
}
/** Send a control message to one person in the call. False when there is no open channel. */
export function sendControl(uid: string, msg: unknown) {
  const ch = conns.get(uid)?.ctl;
  if (!ch || ch.readyState !== 'open') return false;
  try {
    ch.send(JSON.stringify(msg));
    return true;
  } catch {
    return false;
  }
}
/** What the screen share is: only a whole monitor can be controlled. */
export function screenSurface(): string | null {
  if (!call$.get().screen || !videoTrack) return null;
  const s = videoTrack.getSettings() as MediaTrackSettings & { displaySurface?: string };
  return s.displaySurface ?? 'unknown';
}

// ---------- engine state ----------
interface Conn {
  uid: string;
  session: string;
  pc: RTCPeerConnection;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  pending: RTCIceCandidateInit[];
  queue: Promise<unknown>;
  videoSender: RTCRtpSender | null;
  audioSender: RTCRtpSender | null;
  /** Seen in the room's list; until then the connection came from their first message. */
  listed: boolean;
  offeredAt: number;
  watchdog: ReturnType<typeof setInterval> | null;
  retry: ReturnType<typeof setTimeout> | null;
  remote: MediaStream;
  /** Remote control messages (screen control), straight between the two of them. */
  ctl: RTCDataChannel | null;
}

let me = '';
let session = '';
let seq = 0;
let room: Room | null = null;
let local: MediaStream | null = null;
let videoTrack: MediaStreamTrack | null = null;
const conns = new Map<string, Conn>();
let unsubs: Unsubscribe[] = [];
let beat: ReturnType<typeof setInterval> | null = null;
let servers: RTCIceServer[] = STUN;
let joinToken = 0;

const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join('');
const peerRef = () => doc(db, room!.basePath, 'peers', me);

function myPeerDoc() {
  const s = call$.get();
  return { muted: s.muted || s.noMic, deafened: s.deafened, video: s.video, screen: s.screen };
}
function publish() {
  if (!room || !me) return;
  updateDoc(peerRef(), { ...myPeerDoc(), at: serverTimestamp() }).catch(() => {});
}

function send(conn: Conn, type: 'description' | 'candidate', payload: unknown) {
  if (!room) return;
  addDoc(collection(db, room.basePath, 'signals'), {
    from: me,
    to: conn.uid,
    session,
    toSession: conn.session,
    type,
    payload: JSON.stringify(payload),
    seq: ++seq,
    at: serverTimestamp(),
  }).catch(() => {});
}

function closeConn(uid: string) {
  const c = conns.get(uid);
  if (!c) return;
  conns.delete(uid);
  ctlGone?.(uid);
  if (c.watchdog) clearInterval(c.watchdog);
  if (c.retry) clearTimeout(c.retry);
  c.retry = null;
  try {
    c.pc.close();
  } catch {
    /* already closed */
  }
  untrack(uid);
  patch((s) => {
    const streams = { ...s.streams };
    const links = { ...s.links };
    delete streams[uid];
    delete links[uid];
    return { streams, links };
  });
}

function openConn(uid: string, peerSession: string): Conn {
  const pc = new RTCPeerConnection({ iceServers: servers });
  const conn: Conn = {
    uid,
    session: peerSession,
    pc,
    polite: me < uid,
    makingOffer: false,
    ignoreOffer: false,
    pending: [],
    queue: Promise.resolve(),
    videoSender: null,
    audioSender: null,
    listed: false,
    offeredAt: 0,
    watchdog: null,
    retry: null,
    remote: new MediaStream(),
    ctl: null,
  };
  conns.set(uid, conn);
  // Agreed on both sides (same id), so neither has to announce it.
  try {
    const ctl = pc.createDataChannel('ctl', { negotiated: true, id: 7, ordered: true });
    ctl.onmessage = (e) => {
      if (typeof e.data === 'string' && e.data.length < 8192) ctlHandler?.(uid, e.data);
    };
    conn.ctl = ctl;
  } catch {
    /* no data channels here: no remote control */
  }
  // An offer that got lost (the other side was not ready yet): send it again until answered.
  // This keeps running once connected too: turning on the camera, the mic or a screen share
  // later sends a new offer, and if that one is lost the others would never see or hear it.
  conn.watchdog = setInterval(() => {
    if (pc.connectionState === 'closed') {
      if (conn.watchdog) clearInterval(conn.watchdog);
      conn.watchdog = null;
      return;
    }
    if (pc.signalingState === 'have-local-offer' && pc.localDescription && Date.now() - conn.offeredAt > 4000) {
      conn.offeredAt = Date.now();
      send(conn, 'description', pc.localDescription);
    }
  }, 2000);
  for (const tr of local?.getTracks() ?? []) {
    const sender = pc.addTrack(tr, local!);
    if (tr.kind === 'video') conn.videoSender = sender;
    else conn.audioSender = sender;
  }
  pc.onnegotiationneeded = async () => {
    try {
      conn.makingOffer = true;
      await pc.setLocalDescription();
      conn.offeredAt = Date.now();
      send(conn, 'description', pc.localDescription);
    } catch {
      /* the other side's offer wins; we answer it instead */
    } finally {
      conn.makingOffer = false;
    }
  };
  pc.onicecandidate = ({ candidate }) => {
    if (candidate) send(conn, 'candidate', candidate.toJSON());
  };
  pc.ontrack = (e) => {
    // Browsers are allowed to deliver audio and video in separate events/streams.
    // Keep one aggregate stream per peer so adding video never replaces the audio track.
    if (!conn.remote.getTrackById(e.track.id)) conn.remote.addTrack(e.track);
    const stream = conn.remote;
    if (e.track.kind === 'audio') trackSpeaking(uid, stream);
    const bump = () => patch((s) => ({ tick: s.tick + 1 }));
    e.track.onunmute = bump;
    e.track.onmute = bump;
    e.track.onended = bump;
    patch((s) => ({ streams: { ...s.streams, [uid]: stream }, tick: s.tick + 1 }));
  };
  pc.onconnectionstatechange = () => {
    patch((s) => ({ links: { ...s.links, [uid]: pc.connectionState } }));
    // A failed link asks both sides for a fresh route (ICE restart) over the same connection.
    // Rebuilding the connection on one side only would leave the two ends out of step.
    if (pc.connectionState === 'failed') pc.restartIce();
  };
  return conn;
}

async function handleSignal(conn: Conn, type: string, payload: string) {
  const pc = conn.pc;
  const data = JSON.parse(payload);
  if (type === 'description') {
    const desc = data as RTCSessionDescriptionInit;
    const collision = desc.type === 'offer' && (conn.makingOffer || pc.signalingState !== 'stable');
    conn.ignoreOffer = !conn.polite && collision;
    if (conn.ignoreOffer) return;
    await pc.setRemoteDescription(desc);
    for (const c of conn.pending.splice(0)) await pc.addIceCandidate(c).catch(() => {});
    if (desc.type === 'offer') {
      await pc.setLocalDescription();
      send(conn, 'description', pc.localDescription);
    }
  } else if (type === 'candidate') {
    if (!pc.remoteDescription) conn.pending.push(data);
    else await pc.addIceCandidate(data).catch(() => {});
  }
}

// ---------- who is speaking ----------
let audioCtx: AudioContext | null = null;
const meters = new Map<string, { src: MediaStreamAudioSourceNode; an: AnalyserNode; buf: Float32Array<ArrayBuffer>; hold: number }>();
let meterLoop: ReturnType<typeof setInterval> | null = null;
function trackSpeaking(uid: string, stream: MediaStream) {
  if (!stream.getAudioTracks().length) return;
  try {
    audioCtx ??= new AudioContext();
    audioCtx.resume().catch(() => {});
    untrack(uid);
    const src = audioCtx.createMediaStreamSource(stream);
    const an = audioCtx.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    meters.set(uid, { src, an, buf: new Float32Array(an.fftSize), hold: 0 });
  } catch {
    return;
  }
  meterLoop ??= setInterval(() => {
    const now = Date.now();
    const s = call$.get();
    let changed = false;
    const next = { ...s.speaking };
    for (const [id, m] of meters) {
      m.an.getFloatTimeDomainData(m.buf);
      let sum = 0;
      for (const v of m.buf) sum += v * v;
      const loud = Math.sqrt(sum / m.buf.length) > 0.018;
      const silenced = id === me ? s.muted || s.noMic : s.peers[id]?.muted;
      if (loud && !silenced) m.hold = now + 350;
      const on = m.hold > now;
      if (!!next[id] !== on) {
        next[id] = on;
        changed = true;
      }
    }
    if (changed) patch({ speaking: next });
  }, 120);
}
function untrack(uid: string) {
  const m = meters.get(uid);
  if (!m) return;
  try {
    m.src.disconnect();
  } catch {
    /* gone */
  }
  meters.delete(uid);
}

// ---------- public ----------
export type JoinError = 'mic-denied' | 'unsupported' | 'busy';

/** Join a room (leaving any other). Resolves when connected to Firestore; people connect as they are found. */
export async function joinRoom(r: Room, opts: { video?: boolean; watch?: boolean } = {}): Promise<JoinError | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) return 'unsupported';
  if (room?.basePath === r.basePath) return null;
  if (room) await leaveRoom();
  if (typeof RTCPeerConnection === 'undefined' || !navigator.mediaDevices?.getUserMedia) return 'unsupported';
  const token = ++joinToken;
  me = uid;
  room = r;
  session = rid();
  seq = 0;
  patch({ ...IDLE, room: r, phase: 'joining', joinedAt: Date.now() });

  // The microphone and the camera are asked for separately: on iPhones one request for both
  // can fail as a whole, which used to leave the call with video and no voice.
  const stream = new MediaStream();
  const mic = opts.watch ? null : await getMic();
  if (mic) stream.addTrack(mic);
  const noMic = !mic;
  if (opts.video && !opts.watch) {
    const cam = await getCamera();
    if (cam) stream.addTrack(cam);
  }
  if (token !== joinToken) {
    stream.getTracks().forEach((t) => t.stop());
    return null;
  }
  local = stream;
  videoTrack = stream.getVideoTracks()[0] ?? null;
  if (mic) watchMic(mic);
  trackSpeaking(me, stream);
  servers = await iceServers();
  patch({ local: stream, noMic, muted: noMic, video: !!videoTrack });

  await setDoc(peerRef(), { uid: me, session, joinedAt: serverTimestamp(), at: serverTimestamp(), ...myPeerDoc() });
  if (token !== joinToken) return null;

  // The handshake messages meant for me.
  unsubs.push(
    onSnapshot(query(collection(db, r.basePath, 'signals'), where('to', '==', me)), (qs) => {
      const items = qs
        .docChanges()
        .filter((c) => c.type === 'added')
        .map((c) => ({ ref: c.doc.ref, ...(c.doc.data() as { from: string; session: string; toSession: string; type: string; payload: string; seq: number }) }))
        .sort((a, b) => a.seq - b.seq);
      for (const s of items) {
        deleteDoc(s.ref).catch(() => {});
        if (s.toSession !== session || typeof s.payload !== 'string') continue;
        let conn = conns.get(s.from);
        if (conn && conn.session !== s.session) {
          closeConn(s.from);
          conn = undefined;
        }
        conn ??= openConn(s.from, s.session);
        const c = conn;
        c.queue = c.queue.then(() => handleSignal(c, s.type, s.payload)).catch(() => {});
      }
    }),
  );

  // Who is in the room.
  unsubs.push(
    onSnapshot(collection(db, r.basePath, 'peers'), (qs) => {
      const all = qs.docs.map((d) => peerFrom(d.id, d.data()));
      const live = livePeers(all).filter((p) => p.uid !== me);
      const peers: Record<string, PeerInfo> = {};
      for (const p of live) peers[p.uid] = p;
      for (const [uid, c] of [...conns]) {
        const p = peers[uid];
        // Gone, or back with a new session. A connection opened by their first message
        // waits until they show up in the list (the list can lag behind the message).
        if ((p && p.session !== c.session) || (!p && c.listed)) closeConn(uid);
        else if (p) c.listed = true;
      }
      for (const p of live) {
        // In a live only the host and each viewer connect (viewers don't connect to each other).
        if (r.kind === 'live' && me !== r.host && p.uid !== r.host) continue;
        if (!conns.has(p.uid) && p.session) openConn(p.uid, p.session).listed = true;
      }
      // Someone removed us (another device joined with this account): stop here.
      const mine = all.find((p) => p.uid === me);
      if (mine && mine.session && mine.session !== session && !qs.metadata.hasPendingWrites) {
        leaveRoom(false);
        return;
      }
      patch({ peers, phase: 'live' });
    }),
  );

  beat = setInterval(publish, HEARTBEAT_MS);
  window.addEventListener('pagehide', onPageHide);
  document.addEventListener('visibilitychange', onVisible);
  return null;
}

// ---------- keeping the microphone and camera alive (iPhones stop them) ----------
async function getMic(): Promise<MediaStreamTrack | null> {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    return s.getAudioTracks()[0] ?? null;
  } catch {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      return s.getAudioTracks()[0] ?? null;
    } catch {
      return null;
    }
  }
}
async function getCamera(facing: 'user' | 'environment' = 'user'): Promise<MediaStreamTrack | null> {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: facing } });
    return s.getVideoTracks()[0] ?? null;
  } catch {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true });
      return s.getVideoTracks()[0] ?? null;
    } catch {
      return null;
    }
  }
}
/** When the system takes the microphone away (a phone call, the app in the background), get it back. */
function watchMic(track: MediaStreamTrack) {
  track.onended = () => {
    if (room && local?.getAudioTracks()[0] === track) void reacquireMic();
  };
}
let reacquiring = false;
async function reacquireMic() {
  if (reacquiring || !room) return;
  reacquiring = true;
  try {
    const t = await getMic();
    if (room) await useAudioTrack(t);
  } finally {
    reacquiring = false;
  }
}
async function useAudioTrack(track: MediaStreamTrack | null) {
  if (!local) return;
  const old = local.getAudioTracks()[0];
  if (old && old !== track) {
    local.removeTrack(old);
    old.onended = null;
    old.stop();
  }
  const s = call$.get();
  if (track) {
    track.enabled = !s.muted && !s.deafened;
    local.addTrack(track);
    watchMic(track);
  }
  for (const c of conns.values()) {
    if (c.audioSender) await c.audioSender.replaceTrack(track).catch(() => {});
    else if (track) c.audioSender = c.pc.addTrack(track, local); // renegotiates on its own
  }
  untrack(me);
  trackSpeaking(me, local);
  patch({ noMic: !track, ...(track ? {} : { muted: true }) });
  publish();
}
function onVisible() {
  if (document.visibilityState !== 'visible' || !room) return;
  const s = call$.get();
  const mic = local?.getAudioTracks()[0];
  if (!s.noMic && (!mic || mic.readyState === 'ended')) void reacquireMic();
  if (s.video && !s.screen && (!videoTrack || videoTrack.readyState === 'ended')) void setVideo(true);
}

function onPageHide() {
  if (room && me) deleteDoc(peerRef()).catch(() => {});
}

/** Leave the current room. For a DM, the last one out ends the call for everyone. */
export async function leaveRoom(removeSelf = true) {
  const r = room;
  joinToken++;
  unsubs.forEach((u) => u());
  unsubs = [];
  if (beat) clearInterval(beat);
  beat = null;
  window.removeEventListener('pagehide', onPageHide);
  document.removeEventListener('visibilitychange', onVisible);
  for (const uid of [...conns.keys()]) closeConn(uid);
  untrack(me);
  local?.getTracks().forEach((t) => t.stop());
  local = null;
  videoTrack = null;
  const othersLeft = Object.keys(call$.get().peers).length;
  room = null;
  call$.set(IDLE);
  if (!r || !me) return;
  if (removeSelf) await deleteDoc(doc(db, r.basePath, 'peers', me)).catch(() => {});
  if (r.kind === 'dm' && othersLeft === 0) await updateDoc(doc(db, 'dms', r.id), { call: null }).catch(() => {});
}

/** Mute or unmute. Unmuting without a microphone asks for it again; false when it still is not there. */
export async function setMuted(muted: boolean): Promise<boolean> {
  const s = call$.get();
  if (s.noMic) {
    if (muted || !room) return false;
    const t = await getMic();
    if (!t) return false;
    patch({ muted: false });
    await useAudioTrack(t);
    return true;
  }
  local?.getAudioTracks().forEach((t) => (t.enabled = !muted));
  patch({ muted, ...(muted ? {} : { deafened: false }) });
  publish();
  return true;
}

export function setDeafened(deafened: boolean) {
  local?.getAudioTracks().forEach((t) => (t.enabled = !deafened && !call$.get().muted));
  patch({ deafened });
  publish();
}

async function useVideoTrack(track: MediaStreamTrack | null) {
  const old = videoTrack;
  videoTrack = track;
  if (old) {
    local?.removeTrack(old);
    old.stop();
  }
  if (track) local?.addTrack(track);
  for (const c of conns.values()) {
    if (c.videoSender) await c.videoSender.replaceTrack(track).catch(() => {});
    else if (track && local) c.videoSender = c.pc.addTrack(track, local); // renegotiates on its own
  }
  patch((s) => ({ tick: s.tick + 1 }));
}

export async function setVideo(on: boolean): Promise<boolean> {
  if (!room) return false;
  if (!on) {
    await useVideoTrack(null);
    patch({ video: false, screen: false });
    publish();
    return true;
  }
  const cam = await getCamera();
  if (!cam || !room) {
    cam?.stop();
    return false;
  }
  await useVideoTrack(cam);
  patch({ video: true, screen: false });
  publish();
  return true;
}

export const canShareScreen = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices && 'getDisplayMedia' in navigator.mediaDevices;

export async function setScreen(on: boolean): Promise<boolean> {
  if (!room) return false;
  if (!on) {
    await useVideoTrack(null);
    patch({ screen: false, video: false });
    publish();
    return true;
  }
  try {
    const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
    const track = s.getVideoTracks()[0];
    track.onended = () => {
      if (videoTrack === track) setScreen(false);
    };
    await useVideoTrack(track);
    patch({ screen: true, video: false });
    publish();
    return true;
  } catch {
    return false;
  }
}

/** Switch between the front and back camera (phones). */
export async function flipCamera() {
  if (!videoTrack || call$.get().screen) return;
  const facing = videoTrack.getSettings().facingMode === 'environment' ? 'user' : 'environment';
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing } });
    await useVideoTrack(s.getVideoTracks()[0]);
  } catch {
    /* only one camera */
  }
}

export const inRoom = (basePath: string) => call$.get().room?.basePath === basePath;

// ---------- rooms ----------
export const dmRoom = (dmId: string, title: string): Room => ({ basePath: `dms/${dmId}`, kind: 'dm', serverId: null, id: dmId, title, url: `/channels/@me/${dmId}` });
export const voiceRoom = (serverId: string, channelId: string, title: string): Room => ({
  basePath: `servers/${serverId}/channels/${channelId}`,
  kind: 'voice',
  serverId,
  id: channelId,
  title,
  url: `/channels/${serverId}/${channelId}`,
});

/** Call everyone in a DM: join, then ring them (and push a notification to their phones). */
export async function startDmCall(dmId: string, title: string, video: boolean): Promise<JoinError | null> {
  const err = await joinRoom(dmRoom(dmId, title), { video });
  if (err) return err;
  await updateDoc(doc(db, 'dms', dmId), { call: { by: me, at: serverTimestamp(), video } }).catch(() => {});
  const { notifyPush } = await import('./push');
  notifyPush(`dms/${dmId}/call`);
  return null;
}

/** Turn down a call. In a one-to-one DM that ends it for the caller too. */
export async function declineDmCall(dmId: string, oneToOne: boolean) {
  if (oneToOne) await updateDoc(doc(db, 'dms', dmId), { call: null }).catch(() => {});
}
