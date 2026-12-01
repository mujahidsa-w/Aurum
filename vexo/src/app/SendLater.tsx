import { Clock, Send, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, closePopover, Field, Modal, openPopover, toast, toastError } from '../components/ui';
import { cancelScheduled, scheduleMessage, sendScheduled } from '../data/api';
import { useScheduled } from '../data/hooks';
import type { ChatTarget, Scheduled } from '../data/types';
import { t as tr, useT } from '../lib/i18n';
import { prefs } from '../lib/prefs';

const loc = () => (prefs.get().locale === 'ar' ? 'ar' : 'en-US');
export function whenLabel(at: number) {
  const d = new Date(at);
  const today = new Date();
  const tomorrow = new Date(Date.now() + 86400000);
  const time = d.toLocaleTimeString(loc(), { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return tr('later.todayAt', { time });
  if (d.toDateString() === tomorrow.toDateString()) return tr('later.tomorrowAt', { time });
  return d.toLocaleString(loc(), { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

function at(dayOffset: number, hour: number) {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
}
const toLocalInput = (ms: number) => {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
};

/** Pick when a message goes out. */
export function SendLaterModal({ text, onClose, onSchedule }: { text: string; onClose: () => void; onSchedule: (at: number) => Promise<void> }) {
  const t = useT();
  const presets = useMemo(() => {
    const now = Date.now();
    const list = [{ id: 'hour', label: t('later.inHour'), at: now + 3600000 }];
    if (at(0, 21) > now + 15 * 60000) list.push({ id: 'tonight', label: t('later.tonight'), at: at(0, 21) });
    list.push({ id: 'midnight', label: t('later.midnight'), at: at(1, 0) });
    list.push({ id: 'morning', label: t('later.tomorrow'), at: at(1, 9) });
    return list;
  }, [t]);
  const [pick, setPick] = useState<number>(presets[0].at);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const chosen = custom ? new Date(custom).getTime() : pick;
  const ok = Number.isFinite(chosen) && chosen > Date.now() + 30000 && chosen < Date.now() + 30 * 86400000;
  return (
    <Modal
      open
      onClose={onClose}
      title={t('later.title')}
      sub={t('later.sub')}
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
                await onSchedule(chosen);
                toast(t('later.done', { when: whenLabel(chosen) }), 'success');
                onClose();
              } catch (e) {
                toastError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('later.schedule')}
          </Button>
        </>
      }
    >
      <blockquote className="later-preview" dir="auto">
        {text}
      </blockquote>
      <div className="later-presets" role="radiogroup" aria-label={t('later.title')}>
        {presets.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={!custom && pick === p.at}
            className={!custom && pick === p.at ? 'later-preset is-on' : 'later-preset'}
            onClick={() => {
              setCustom('');
              setPick(p.at);
            }}
          >
            <strong>{p.label}</strong>
            <span>{whenLabel(p.at)}</span>
          </button>
        ))}
      </div>
      <Field label={t('later.custom')} type="datetime-local" value={custom} min={toLocalInput(Date.now() + 60000)} onChange={(e) => setCustom(e.target.value)} />
    </Modal>
  );
}

export function scheduleFrom(target: ChatTarget, out: { content: string; mentions: string[]; everyone: boolean }, snippet: string, when: number) {
  return scheduleMessage(target, { content: out.content, mentions: out.mentions, mentionsEveryone: out.everyone, snippet }, when);
}

/** Above the composer: messages waiting to go out in this conversation. */
export function ScheduledBar({ target }: { target: ChatTarget }) {
  const t = useT();
  const all = useScheduled();
  const here = useMemo(() => (all ?? []).filter((s) => s.basePath === target.basePath), [all, target.basePath]);
  if (!here.length) return null;
  return (
    <button
      type="button"
      className="scheduled-bar"
      onClick={(e) => openPopover(e.currentTarget, <ScheduledList items={here} />, 'top', 'start')}
    >
      <Clock size={15} aria-hidden />
      <span>{here.length === 1 ? t('later.one', { when: whenLabel(here[0].sendAt) }) : t('later.many', { n: here.length, when: whenLabel(here[0].sendAt) })}</span>
    </button>
  );
}

function ScheduledList({ items }: { items: Scheduled[] }) {
  const t = useT();
  return (
    <div className="scheduled-list" role="dialog" aria-label={t('later.title')}>
      <h3>{t('later.waiting')}</h3>
      {items.map((s) => (
        <div key={s.id} className="scheduled-item">
          <div>
            <time>{whenLabel(s.sendAt)}</time>
            <p dir="auto">{s.snippet || s.content}</p>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label={t('later.sendNow')}
            title={t('later.sendNow')}
            onClick={() => {
              closePopover();
              sendScheduled(s).catch(toastError);
            }}
          >
            <Send size={16} className="flip-rtl" />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={t('later.cancel')}
            title={t('later.cancel')}
            onClick={() => {
              closePopover();
              cancelScheduled(s.id).then(() => toast(t('later.cancelled')), toastError);
            }}
          >
            <Trash2 size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}

/** While Vexo is open it sends your scheduled messages on time itself. */
export function ScheduledSender() {
  const list = useScheduled();
  const busy = useRef(new Set<string>());
  useEffect(() => {
    if (!list?.length) return;
    const next = list[0].sendAt;
    const run = () => {
      for (const s of list) {
        if (s.sendAt > Date.now() || busy.current.has(s.id)) continue;
        busy.current.add(s.id);
        sendScheduled(s).catch(() => busy.current.delete(s.id));
      }
    };
    const id = setTimeout(run, Math.max(0, Math.min(next - Date.now(), 2 ** 31 - 1)));
    return () => clearTimeout(id);
  }, [list]);
  return null;
}

/** At the end of a conversation: each message waiting to go out, as a dashed pill. */
export function ScheduledPills({ target }: { target: ChatTarget }) {
  const t = useT();
  const all = useScheduled();
  const here = useMemo(() => (all ?? []).filter((s) => s.basePath === target.basePath), [all, target.basePath]);
  if (!here.length) return null;
  return (
    <div className="scheduled-pills">
      {here.map((s) => (
        <button key={s.id} type="button" className="scheduled-pill" onClick={(e) => openPopover(e.currentTarget, <ScheduledList items={[s]} />, 'top', 'end')}>
          <Clock size={14} aria-hidden />
          <span className="scheduled-pill-text" dir="auto">
            «{s.snippet || s.content}»
          </span>
          <span className="scheduled-pill-when">{t('later.sendsAt', { when: whenLabel(s.sendAt) })}</span>
        </button>
      ))}
    </div>
  );
}
