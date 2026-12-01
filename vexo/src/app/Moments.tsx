// Moments: a line or a photo that disappears after a day. A strip of circles opens a
// full-screen viewer; you see who has seen yours.
import { Eye, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { Button, Modal, Portal, toast, toastError } from '../components/ui';
import { deleteMoment, loadFile, markMomentSeen, MOMENT_MS, postMoment } from '../data/api';
import { useMoments, useMyServerIds, useServer, useUser, useUsers, type MomentGroup } from '../data/hooks';
import { myUid, useMe } from '../data/session';
import type { Moment } from '../data/types';
import { useT } from '../lib/i18n';
import { createStore } from '../lib/store';
import { formatRelative } from '../lib/time';

export const MOMENT_BGS = [
  'linear-gradient(135deg, #ff8a4c, #c2410c)',
  'linear-gradient(135deg, #4da3ff, #1e3a8a)',
  'linear-gradient(135deg, #9b7bff, #4c1d95)',
  'linear-gradient(135deg, #3fcf8e, #065f46)',
  'linear-gradient(135deg, #ff6f9d, #9d174d)',
  'linear-gradient(135deg, #2b3445, #0b0f17)',
];

/** Which person's moments are open in the viewer. */
const viewer$ = createStore<{ authorId: string; space: string | null } | null>(null);
const composer$ = createStore<{ space: string | null } | null>(null);
export const openMoments = (authorId: string, space: string | null = null) => viewer$.set({ authorId, space });
export const openNewMoment = (space: string | null = null) => composer$.set({ space });

/** A row of people with moments. With `space`, only that space's. */
export function MomentsStrip({ space = null }: { space?: string | null }) {
  const t = useT();
  const me = useMe();
  const groups = useMoments(space);
  const mine = groups.find((g) => g.authorId === me?.id);
  return (
    <div className="moments-strip" role="list" aria-label={t('mo.title')}>
      <div role="listitem" className="moment-bubble is-add">
        {mine ? (
          <>
            <button type="button" onClick={() => openMoments(mine.authorId, space)} aria-label={t('mo.yours')}>
              <span className="moment-ring is-seen">
                <Avatar user={me} size={46} noFrame />
              </span>
              <span className="moment-name">{t('mo.you')}</span>
            </button>
            <button type="button" className="moment-plus" aria-label={t('mo.add')} onClick={() => composer$.set({ space })}>
              <Plus size={14} />
            </button>
          </>
        ) : (
          <button type="button" onClick={() => composer$.set({ space })} aria-label={t('mo.add')}>
            <span className="moment-ring is-empty">
              <Plus size={24} aria-hidden />
            </span>
            <span className="moment-name">{t('mo.you')}</span>
          </button>
        )}
      </div>
      {groups
        .filter((g) => g.authorId !== me?.id)
        .map((g) => (
          <StripPerson key={g.authorId} group={g} space={space} />
        ))}
    </div>
  );
}

function StripPerson({ group, space }: { group: MomentGroup; space: string | null }) {
  const user = useUser(group.authorId);
  return (
    <div role="listitem" className="moment-bubble">
      <button type="button" onClick={() => openMoments(group.authorId, space)} aria-label={user?.displayName ?? '…'}>
        <span className={group.unseen ? 'moment-ring' : 'moment-ring is-seen'}>
          <Avatar user={user} size={46} noFrame />
        </span>
        <span className="moment-name">{user?.displayName ?? '…'}</span>
      </button>
    </div>
  );
}

/** Mounted once: the viewer and the composer, when open. */
export function MomentsHost() {
  const v = viewer$.use();
  const c = composer$.use();
  return (
    <>
      {v ? <MomentViewer authorId={v.authorId} space={v.space} onClose={() => viewer$.set(null)} /> : null}
      {c ? <NewMoment space={c.space} onClose={() => composer$.set(null)} /> : null}
    </>
  );
}

const STORY_MS = 6000;

function MomentViewer({ authorId, space, onClose }: { authorId: string; space: string | null; onClose: () => void }) {
  const t = useT();
  const groups = useMoments(space);
  const gi = groups.findIndex((g) => g.authorId === authorId);
  const group = groups[gi];
  const [index, setIndex] = useState(() => {
    const g = groups.find((x) => x.authorId === authorId);
    const first = g?.items.findIndex((m) => !m.seenBy.includes(myUid())) ?? 0;
    return first > 0 ? first : 0;
  });
  const [paused, setPaused] = useState(false);
  const [showSeen, setShowSeen] = useState(false);
  const item = group?.items[Math.min(index, (group?.items.length ?? 1) - 1)];
  const user = useUser(authorId);
  const server = useServer(item?.serverId ?? null);
  const mine = authorId === myUid();
  const image = useMomentImage(item?.image ?? null);

  useEffect(() => {
    if (item) markMomentSeen(item);
  }, [item]);
  useEffect(() => {
    if (group === undefined) {
      // Gone (deleted or expired), or not loaded yet: give it a moment before closing.
      const id = setTimeout(onClose, 1500);
      return () => clearTimeout(id);
    }
  }, [group, groups.length, onClose]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') step(document.documentElement.dir === 'rtl' ? -1 : 1);
      else if (e.key === 'ArrowLeft') step(document.documentElement.dir === 'rtl' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (!group || !item) return null;

  function step(d: number) {
    const next = index + d;
    if (next >= 0 && next < group.items.length) return setIndex(next);
    const ng = groups[gi + (d > 0 ? 1 : -1)];
    if (ng && ng.authorId !== myUid()) {
      viewer$.set({ authorId: ng.authorId, space });
      setIndex(d > 0 ? 0 : ng.items.length - 1);
    } else if (d > 0) onClose();
  }

  return (
    <Portal>
      <div className="moment-viewer" role="dialog" aria-modal aria-label={t('mo.title')}>
        <div className="moment-stage" style={item.image ? undefined : { background: MOMENT_BGS[item.bg] ?? MOMENT_BGS[0] }}>
          <div className="moment-bars" aria-hidden>
            {group.items.map((m, i) => (
              <span key={m.id} className="moment-bar">
                <i
                  key={`${m.id}:${i === index}`}
                  className={i < index ? 'is-done' : i === index ? 'is-now' : ''}
                  style={{ animationDuration: `${STORY_MS}ms`, animationPlayState: paused || showSeen ? 'paused' : 'running' }}
                  onAnimationEnd={() => i === index && step(1)}
                />
              </span>
            ))}
          </div>
          <header className="moment-head">
            <Avatar user={user} size={36} noFrame />
            <div>
              <strong>{user?.displayName ?? '…'}</strong>
              <span>
                {formatRelative(item.createdAt)} · {server ? server.name : t('mo.friends')}
              </span>
            </div>
            <button type="button" className="moment-x" aria-label={t('c.close')} onClick={onClose}>
              <X size={22} />
            </button>
          </header>
          {item.image ? image ? <img className="moment-img" src={image} alt="" /> : <img className="moment-img is-thumb" src={item.thumb ?? ''} alt="" /> : null}
          {item.text ? (
            <p className={item.image ? 'moment-caption' : 'moment-text'} dir="auto">
              {item.text}
            </p>
          ) : null}
          <button type="button" className="moment-tap is-prev" aria-label={t('mo.prev')} onClick={() => step(-1)} onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(false)} onPointerLeave={() => setPaused(false)} />
          <button type="button" className="moment-tap is-next" aria-label={t('mo.next')} onClick={() => step(1)} onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(false)} onPointerLeave={() => setPaused(false)} />
          {mine ? (
            <footer className="moment-foot">
              <button type="button" className="moment-seen" onClick={() => setShowSeen((v) => !v)}>
                <Eye size={18} aria-hidden /> {t('mo.seenBy', { n: item.seenBy.length })}
              </button>
              <button
                type="button"
                className="moment-del"
                aria-label={t('mo.delete')}
                onClick={() =>
                  deleteMoment(item).then(() => {
                    toast(t('mo.deleted'));
                    if (group.items.length === 1) onClose();
                    else setIndex((i) => Math.max(0, i - 1));
                  }, toastError)
                }
              >
                <Trash2 size={18} />
              </button>
            </footer>
          ) : null}
          {mine && showSeen ? <SeenList ids={item.seenBy} onClose={() => setShowSeen(false)} /> : null}
        </div>
      </div>
    </Portal>
  );
}

function SeenList({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const t = useT();
  const users = useUsers(ids.slice(0, 50));
  return (
    <div className="moment-seen-list" role="dialog" aria-label={t('mo.seenBy', { n: ids.length })}>
      <header>
        <strong>{t('mo.seenBy', { n: ids.length })}</strong>
        <button type="button" className="icon-btn" aria-label={t('c.close')} onClick={onClose}>
          <X size={18} />
        </button>
      </header>
      {ids.length ? (
        <ul>
          {ids.slice(0, 50).map((id) => (
            <li key={id}>
              <Avatar user={users[`users/${id}`]} size={28} noFrame />
              <span>{users[`users/${id}`]?.displayName ?? '…'}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p>{t('mo.noViews')}</p>
      )}
    </div>
  );
}

function useMomentImage(id: string | null) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    setSrc(null);
    if (!id) return;
    let live = true;
    loadFile(id).then((s) => live && setSrc(s));
    return () => {
      live = false;
    };
  }, [id]);
  return src;
}

function NewMoment({ space, onClose }: { space: string | null; onClose: () => void }) {
  const t = useT();
  const [text, setText] = useState('');
  const [bg, setBg] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [where, setWhere] = useState<string | null>(space);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  const sids = useMyServerIds() ?? [];
  const ok = !!text.trim() || !!file;
  return (
    <Modal
      open
      onClose={onClose}
      title={t('mo.new')}
      sub={t('mo.newSub')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('c.cancel')}
          </Button>
          <Button
            disabled={!ok}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await postMoment({ text, bg, file }, where);
                toast(t('mo.posted'), 'success');
                onClose();
              } catch (e) {
                toastError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('mo.share')}
          </Button>
        </>
      }
    >
      <div className="moment-compose" style={preview ? undefined : { background: MOMENT_BGS[bg] }}>
        {preview ? <img src={preview} alt="" /> : null}
        <textarea value={text} maxLength={200} onChange={(e) => setText(e.target.value)} placeholder={file ? t('mo.caption') : t('mo.placeholder')} aria-label={file ? t('mo.caption') : t('mo.placeholder')} dir="auto" className={preview ? 'is-caption' : ''} />
      </div>
      <div className="moment-tools">
        {!file ? (
          <div className="moment-bgs" role="radiogroup" aria-label={t('mo.colour')}>
            {MOMENT_BGS.map((b, i) => (
              <button key={b} type="button" role="radio" aria-checked={bg === i} aria-label={`${t('mo.colour')} ${i + 1}`} className={bg === i ? 'moment-bg is-on' : 'moment-bg'} style={{ background: b }} onClick={() => setBg(i)} />
            ))}
          </div>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => setFile(null)}>
            {t('c.removeImage')}
          </Button>
        )}
        <Button size="sm" variant="secondary" onClick={() => input.current?.click()}>
          <ImagePlus size={16} aria-hidden /> {t('mo.photo')}
        </Button>
        <input ref={input} type="file" accept="image/*" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </div>
      <fieldset className="moment-where">
        <legend className="field-label">{t('mo.shareWith')}</legend>
        <label>
          <input type="radio" name="mo-where" checked={where === null} onChange={() => setWhere(null)} /> {t('mo.friends')}
        </label>
        {sids.map((sid) => (
          <SpaceChoice key={sid} sid={sid} checked={where === sid} onPick={() => setWhere(sid)} />
        ))}
      </fieldset>
      <p className="field-hint">{t('mo.lasts')}</p>
    </Modal>
  );
}

function SpaceChoice({ sid, checked, onPick }: { sid: string; checked: boolean; onPick: () => void }) {
  const s = useServer(sid);
  if (!s) return null;
  return (
    <label>
      <input type="radio" name="mo-where" checked={checked} onChange={onPick} /> {s.name}
    </label>
  );
}

/** On a profile: the person's latest moments you can see. */
export function ProfileMoments({ userId }: { userId: string }) {
  const t = useT();
  const groups = useMoments();
  const g = groups.find((x) => x.authorId === userId);
  if (!g) return null;
  return (
    <section className="profile-section">
      <h4>{t('mo.latest')}</h4>
      <div className="profile-moments">
        {g.items.slice(-3).map((m: Moment) => (
          <button key={m.id} type="button" className="profile-moment" style={m.thumb ? { backgroundImage: `url(${m.thumb})` } : { background: MOMENT_BGS[m.bg] }} onClick={() => openMoments(userId)} aria-label={t('mo.open')}>
            {!m.thumb && m.text ? <span dir="auto">{m.text}</span> : null}
          </button>
        ))}
      </div>
    </section>
  );
}

export const momentLeft = (m: Moment) => Math.max(0, m.createdAt + MOMENT_MS - Date.now());
