import { BellOff, Moon, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ServerIcon } from '../components/Avatar';
import { Button, Field, Modal, Switch, toast, toastError } from '../components/ui';
import { saveFocus, setSpaceMuted } from '../data/api';
import { useMutedSpaces, useServer } from '../data/hooks';
import { now$, useMe } from '../data/session';
import type { UserProfile } from '../data/types';
import { activeFocus, ALL_DAYS, clockLabel, hhmmToMinutes, localClock, minutesToHHMM, type FocusMode } from '../lib/focus';
import { useT } from '../lib/i18n';
import { randomId } from '../lib/ids';
import { prefs } from '../lib/prefs';

const DAY_KEYS = ['focus.d0', 'focus.d1', 'focus.d2', 'focus.d3', 'focus.d4', 'focus.d5', 'focus.d6'] as const;

/** When a focus mode ends, in the reader's own clock. */
function endsAt(f: FocusMode, tz: string, now: number) {
  const { minute } = localClock(tz, now);
  return now + (((f.to - minute + 1440) % 1440) || 1440) * 60000;
}

/** "In focus: Study · until 8:00 PM · only DMs come through" on a profile. */
export function FocusLine({ user }: { user: UserProfile | null | undefined }) {
  const t = useT();
  const now = now$.use();
  const f = user ? activeFocus(user.focus, user.tz, now) : null;
  if (!user || !f) return null;
  const until = new Date(endsAt(f, user.tz, now)).toLocaleTimeString(prefs.get().locale === 'ar' ? 'ar' : 'en-US', { hour: 'numeric', minute: '2-digit' });
  return (
    <div className="focus-line">
      <Moon size={16} aria-hidden />
      <div>
        <strong>{t('focus.now', { name: f.name || t('focus.title') })}</strong>
        <span>
          {t('focus.until', { time: until })} · {f.dms ? t('focus.dmsOnly') : t('focus.silent')}
        </span>
      </div>
    </div>
  );
}

export function FocusTab() {
  const t = useT();
  const me = useMe();
  const now = now$.use();
  const locale = prefs.use((p) => p.locale);
  const [editing, setEditing] = useState<FocusMode | null>(null);
  const modes = me?.focus ?? [];
  const current = me ? activeFocus(modes, me.tz, now) : null;
  const save = (next: FocusMode[]) => saveFocus(next).catch(toastError);
  const presets: FocusMode[] = [
    { id: randomId(8), name: t('focus.study'), from: 16 * 60, to: 20 * 60, days: [0, 1, 2, 3, 4], dms: true, on: true },
    { id: randomId(8), name: t('focus.sleep'), from: 0, to: 8 * 60, days: ALL_DAYS, dms: false, on: true },
  ];
  return (
    <section>
      <h2 className="settings-title">{t('focus.title')}</h2>
      <p className="focus-lead">{t('focus.sub')}</p>
      <div className={current ? 'focus-status is-on' : 'focus-status'}>
        <Moon size={18} aria-hidden />
        <span>{current ? t('focus.onNow', { name: current.name }) : t('focus.offNow')}</span>
      </div>
      <ul className="focus-list">
        {modes.map((f) => (
          <li key={f.id} className="focus-card">
            <div className="focus-card-main">
              <strong>{f.name}</strong>
              <span>
                {clockLabel(f.from, locale)} – {clockLabel(f.to, locale)} · {f.days.length === 7 ? t('focus.everyDay') : f.days.map((d) => t(DAY_KEYS[d])).join(' ')}
              </span>
              <span className="focus-card-dms">{f.dms ? t('focus.dmsOnly') : t('focus.silent')}</span>
            </div>
            <Switch checked={f.on} onChange={(v) => save(modes.map((x) => (x.id === f.id ? { ...x, on: v } : x)))} label={t('focus.enable', { name: f.name })} />
            <button type="button" className="icon-btn" aria-label={t('c.edit')} onClick={() => setEditing(f)}>
              <Pencil size={16} />
            </button>
            <button type="button" className="icon-btn" aria-label={t('c.delete')} onClick={() => save(modes.filter((x) => x.id !== f.id))}>
              <Trash2 size={16} />
            </button>
          </li>
        ))}
      </ul>
      <div className="focus-add">
        {modes.length < 4 ? (
          <Button variant="secondary" onClick={() => setEditing({ id: randomId(8), name: '', from: 22 * 60, to: 7 * 60, days: ALL_DAYS, dms: true, on: true })}>
            <Plus size={16} aria-hidden /> {t('focus.add')}
          </Button>
        ) : null}
        {!modes.length
          ? presets.map((p) => (
              <Button key={p.name} variant="ghost" onClick={() => save([...modes, p]).then(() => toast(t('focus.added', { name: p.name }), 'success'))}>
                {p.name} · {clockLabel(p.from, locale)}–{clockLabel(p.to, locale)}
              </Button>
            ))
          : null}
      </div>
      <MutedSpaces />
      {editing ? (
        <FocusEditor
          mode={editing}
          onClose={() => setEditing(null)}
          onSave={(f) => {
            const exists = modes.some((x) => x.id === f.id);
            save(exists ? modes.map((x) => (x.id === f.id ? f : x)) : [...modes, f]);
            setEditing(null);
          }}
        />
      ) : null}
    </section>
  );
}

function FocusEditor({ mode, onClose, onSave }: { mode: FocusMode; onClose: () => void; onSave: (f: FocusMode) => void }) {
  const t = useT();
  const [f, setF] = useState(mode);
  const ok = f.name.trim().length > 0 && f.days.length > 0 && f.from !== f.to;
  return (
    <Modal
      open
      onClose={onClose}
      title={t('focus.edit')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('c.cancel')}
          </Button>
          <Button disabled={!ok} onClick={() => onSave({ ...f, name: f.name.trim().slice(0, 32) })}>
            {t('c.save')}
          </Button>
        </>
      }
    >
      <div className="focus-editor">
        <Field label={t('focus.name')} value={f.name} maxLength={32} placeholder={t('focus.study')} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />
        <div className="focus-times">
          <Field label={t('focus.from')} type="time" value={minutesToHHMM(f.from)} onChange={(e) => setF({ ...f, from: hhmmToMinutes(e.target.value) })} />
          <Field label={t('focus.to')} type="time" value={minutesToHHMM(f.to)} onChange={(e) => setF({ ...f, to: hhmmToMinutes(e.target.value) })} />
        </div>
        <fieldset className="day-chips">
          <legend className="field-label">{t('focus.days')}</legend>
          {[6, 0, 1, 2, 3, 4, 5].map((d) => (
            <button
              key={d}
              type="button"
              className={f.days.includes(d) ? 'day-chip is-on' : 'day-chip'}
              aria-pressed={f.days.includes(d)}
              onClick={() => setF({ ...f, days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d].sort() })}
            >
              {t(DAY_KEYS[d])}
            </button>
          ))}
        </fieldset>
        <Switch checked={f.dms} onChange={(v) => setF({ ...f, dms: v })} label={t('focus.letDms')} sub={t('focus.letDmsSub')} />
      </div>
    </Modal>
  );
}

function MutedSpaces() {
  const t = useT();
  const muted = useMutedSpaces();
  return (
    <div className="muted-spaces">
      <h3 className="settings-sub">{t('mute.title')}</h3>
      <p className="focus-lead">{t('mute.sub')}</p>
      {muted.size ? (
        <ul>
          {[...muted].map((sid) => (
            <MutedRow key={sid} sid={sid} />
          ))}
        </ul>
      ) : (
        <p className="muted-empty">
          <BellOff size={16} aria-hidden /> {t('mute.none')}
        </p>
      )}
    </div>
  );
}

function MutedRow({ sid }: { sid: string }) {
  const t = useT();
  const server = useServer(sid);
  return (
    <li className="muted-row">
      <ServerIcon name={server?.name ?? '…'} icon={server?.icon ?? null} id={sid} size={32} />
      <span>{server?.name ?? '…'}</span>
      <Button size="sm" variant="ghost" onClick={() => setSpaceMuted(sid, false).catch(toastError)}>
        {t('mute.unmute')}
      </Button>
    </li>
  );
}
