// Reporting a post, a person, a live or a comment, with an option to block the person too;
// and the moderation page where app admins go through open reports.
import { addDoc, collection, deleteDoc, doc, getDoc, onSnapshot, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { BadgeCheck, Ban, Check, Flag, ShieldAlert, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { blockUser } from '../data/api';
import { useUser } from '../data/hooks';
import { myUid } from '../data/session';
import { db } from '../firebase';
import { useT, type Key } from '../lib/i18n';
import { navigate } from '../lib/router';
import { createStore } from '../lib/store';
import { Avatar } from './Avatar';
import { useIsAdmin } from './Earnings';
import { Button, confirmDialog, Modal, toast, toastError } from './ui';

export type ReportKind = 'reel' | 'user' | 'live' | 'comment';
export interface ReportReq {
  kind: ReportKind;
  /** The reel, user, live or comment id. */
  target: string;
  /** Whose it is. */
  owner: string;
  /** For a comment: reels/{rid}/messages/{mid}. */
  path?: string;
}
const REASONS = ['spam', 'nudity', 'violence', 'hate', 'harassment', 'scam', 'minor', 'other'] as const;
type Reason = (typeof REASONS)[number];

const req$ = createStore<ReportReq | null>(null);
export const openReport = (r: ReportReq) => req$.set(r);

export async function blockPerson(uid: string, t: ReturnType<typeof useT>) {
  if (!(await confirmDialog({ title: t('rp.blockTitle'), body: t('rp.blockBody'), danger: true, confirmLabel: t('rp.block') }))) return false;
  try {
    await blockUser(uid);
    toast(t('rp.blocked'), 'success');
    return true;
  } catch (e) {
    toastError(e);
    return false;
  }
}

export function ReportHost() {
  const r = req$.use();
  const t = useT();
  const [reason, setReason] = useState<Reason | null>(null);
  const [note, setNote] = useState('');
  const [block, setBlock] = useState(false);
  const [busy, setBusy] = useState(false);
  const owner = useUser(r?.owner ?? null);
  useEffect(() => {
    setReason(null);
    setNote('');
    setBlock(false);
  }, [r]);
  if (!r) return null;
  const close = () => req$.set(null);
  const send = async () => {
    if (!reason) return;
    setBusy(true);
    try {
      await addDoc(collection(db, 'reports'), {
        by: myUid(),
        kind: r.kind,
        target: r.target,
        owner: r.owner,
        path: r.path ?? '',
        reason,
        note: note.trim().slice(0, 500),
        at: serverTimestamp(),
        status: 'open',
      });
      if (block && r.owner !== myUid()) await blockUser(r.owner);
      toast(t('rp.thanks'), 'success');
      close();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={close}
      title={t(`rp.title.${r.kind}` as Key)}
      sub={t('rp.sub')}
      size="sm"
      footer={
        <Button variant="danger" disabled={!reason} loading={busy} onClick={() => void send()}>
          <Flag size={16} aria-hidden /> {t('rp.send')}
        </Button>
      }
    >
      <div className="rp-reasons" role="radiogroup" aria-label={t('rp.why')}>
        {REASONS.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={reason === k} className={reason === k ? 'rp-reason is-on' : 'rp-reason'} onClick={() => setReason(k)}>
            <span className="rp-dot" aria-hidden />
            {t(`rp.r.${k}` as Key)}
          </button>
        ))}
      </div>
      <textarea className="input rp-note" placeholder={t('rp.notePh')} value={note} maxLength={500} rows={2} onChange={(e) => setNote(e.target.value)} dir="auto" />
      {r.owner !== myUid() ? (
        <label className="rp-block">
          <input type="checkbox" checked={block} onChange={(e) => setBlock(e.target.checked)} />
          <span>{t('rp.alsoBlock', { name: owner?.displayName ?? '' })}</span>
        </label>
      ) : null}
    </Modal>
  );
}

// ---------- admin ----------
interface Report {
  id: string;
  by: string;
  kind: ReportKind;
  target: string;
  owner: string;
  path: string;
  reason: Reason;
  note: string;
  at: number;
}

function Target({ r }: { r: Report }) {
  const t = useT();
  const [info, setInfo] = useState<{ text: string; gone: boolean } | null>(null);
  useEffect(() => {
    const p = r.kind === 'reel' ? `reels/${r.target}` : r.kind === 'live' ? `lives/${r.target}` : r.kind === 'comment' ? r.path : '';
    if (!p) return;
    void getDoc(doc(db, p))
      .then((d) => setInfo({ text: String(d.get('caption') ?? d.get('title') ?? d.get('content') ?? ''), gone: !d.exists() }))
      .catch(() => setInfo({ text: '', gone: true }));
  }, [r]);
  if (r.kind === 'user') return null;
  return (
    <p className="mod-target" dir="auto">
      {info?.gone ? <em>{t('mod.gone')}</em> : info?.text || '—'}
    </p>
  );
}

function ReportRow({ r }: { r: Report }) {
  const t = useT();
  const owner = useUser(r.owner);
  const by = useUser(r.by);
  const done = (status: 'done' | 'dismissed') => updateDoc(doc(db, 'reports', r.id), { status, handledBy: myUid(), handledAt: serverTimestamp() });
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      await done('done');
      toast(ok, 'success');
    } catch (e) {
      toastError(e);
    }
  };
  const open = () =>
    r.kind === 'reel' ? navigate(`/channels/@me/reels?r=${r.target}`) : r.kind === 'comment' ? navigate(`/channels/@me/reels?r=${r.path.split('/')[1]}`) : r.kind === 'live' ? navigate('/channels/@me/lives') : navigate(`/channels/@me/profile?u=${r.owner}`);
  return (
    <li className="mod-row">
      <div className="mod-head">
        <span className={`mod-kind is-${r.kind}`}>{t(`mod.k.${r.kind}` as Key)}</span>
        <span className="mod-reason">{t(`rp.r.${r.reason}` as Key)}</span>
        <time>{new Date(r.at).toLocaleString()}</time>
      </div>
      <button type="button" className="mod-owner" onClick={open}>
        <Avatar user={owner} size={36} fallbackId={r.owner} />
        <span>
          <strong>{owner?.displayName ?? '…'}</strong>
          <span>@{owner?.username ?? ''}</span>
        </span>
      </button>
      <Target r={r} />
      {r.note ? (
        <p className="mod-note" dir="auto">
          “{r.note}” — {by?.displayName ?? '…'}
        </p>
      ) : (
        <p className="mod-note">— {by?.displayName ?? '…'}</p>
      )}
      <div className="mod-actions">
        {r.kind === 'reel' ? (
          <Button size="sm" variant="danger" onClick={() => void act(() => deleteDoc(doc(db, 'reels', r.target)), t('mod.removed'))}>
            <Trash2 size={15} aria-hidden /> {t('mod.removePost')}
          </Button>
        ) : null}
        {r.kind === 'comment' && r.path ? (
          <Button size="sm" variant="danger" onClick={() => void act(() => deleteDoc(doc(db, r.path)), t('mod.removed'))}>
            <Trash2 size={15} aria-hidden /> {t('mod.removeComment')}
          </Button>
        ) : null}
        {r.kind === 'live' ? (
          <Button size="sm" variant="danger" onClick={() => void act(() => updateDoc(doc(db, 'lives', r.target), { on: false, endedAt: serverTimestamp() }), t('mod.ended'))}>
            <Ban size={15} aria-hidden /> {t('mod.endLive')}
          </Button>
        ) : null}
        <Button size="sm" variant="secondary" onClick={() => void done('dismissed').catch(toastError)}>
          <X size={15} aria-hidden /> {t('mod.dismiss')}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => void done('done').catch(toastError)}>
          <Check size={15} aria-hidden /> {t('mod.handled')}
        </Button>
      </div>
    </li>
  );
}

/** Admins: verify or un-verify someone (the blue tick). */
export async function setVerified(uid: string, on: boolean) {
  await updateDoc(doc(db, 'users', uid), { verified: on });
}
export function VerifyButton({ uid, on }: { uid: string; on: boolean }) {
  const t = useT();
  const admin = useIsAdmin();
  if (!admin) return null;
  return (
    <button
      type="button"
      className={on ? 'vp-square is-verified' : 'vp-square'}
      aria-label={on ? t('mod.unverify') : t('mod.verify')}
      title={on ? t('mod.unverify') : t('mod.verify')}
      onClick={() =>
        void setVerified(uid, !on)
          .then(() => toast(on ? t('mod.unverified') : t('mod.verified'), 'success'))
          .catch(toastError)
      }
    >
      <BadgeCheck size={20} />
    </button>
  );
}

export function ModerationPage() {
  const t = useT();
  const admin = useIsAdmin();
  const [list, setList] = useState<Report[] | null>(null);
  useEffect(() => {
    if (!admin) return;
    return onSnapshot(
      query(collection(db, 'reports'), where('status', '==', 'open')),
      (qs) =>
        setList(
          qs.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Report, 'id' | 'at'>), at: d.get('at')?.toMillis?.() ?? Date.now() }))
            .sort((a, b) => b.at - a.at),
        ),
      () => setList([]),
    );
  }, [admin]);
  return (
    <div className="phone-page mod-page">
      <header className="page-head">
        <h1>
          <ShieldAlert size={24} aria-hidden /> {t('mod.title')}
        </h1>
      </header>
      {!admin ? (
        <p className="page-empty">{t('mod.only')}</p>
      ) : list === null ? null : list.length === 0 ? (
        <p className="page-empty">{t('mod.none')}</p>
      ) : (
        <ul className="mod-list">
          {list.map((r) => (
            <ReportRow key={r.id} r={r} />
          ))}
        </ul>
      )}
    </div>
  );
}
