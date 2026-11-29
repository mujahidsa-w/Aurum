import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { STATUS } from '../lib/constants.js';
import { normalizeDigits } from '../lib/format.js';
import { nav } from '../lib/nav.js';

// ---------- overlay host: toasts + confirm dialogs ----------

let overlayState = { toasts: [], dialog: null };
const overlayListeners = new Set();
const setOverlay = (patch) => {
  overlayState = { ...overlayState, ...patch };
  overlayListeners.forEach((f) => f(overlayState));
};

export function toast(text, tone = 'ok') {
  const id = Math.random();
  setOverlay({ toasts: [...overlayState.toasts.slice(-1), { id, text, tone }] });
  setTimeout(() => setOverlay({ toasts: overlayState.toasts.filter((t) => t.id !== id) }), 2600);
}

export function confirmDialog({ title, message = '', confirmLabel = 'تأكيد', danger = false }) {
  return new Promise((resolve) => {
    setOverlay({
      dialog: {
        title,
        message,
        confirmLabel,
        danger,
        done: (v) => {
          setOverlay({ dialog: null });
          resolve(v);
        },
      },
    });
  });
}

export function Overlays() {
  const [s, set] = useState(overlayState);
  useEffect(() => {
    overlayListeners.add(set);
    return () => overlayListeners.delete(set);
  }, []);
  const d = s.dialog;
  return (
    <>
      <div class="toasts" role="status" aria-live="polite">
        {s.toasts.map((t) => (
          <div key={t.id} class={'toast ' + t.tone}>
            <Icon name={t.tone === 'err' ? 'alert' : 'check'} size={18} />
            {t.text}
          </div>
        ))}
      </div>
      {d && (
        <div class="scrim" onClick={() => d.done(false)}>
          <div class="dialog" role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>{d.title}</h3>
            {d.message && <p>{d.message}</p>}
            <div class="row end">
              <button class="btn ghost" onClick={() => d.done(false)}>
                إلغاء
              </button>
              <button class={'btn ' + (d.danger ? 'danger' : 'primary')} onClick={() => d.done(true)} autoFocus>
                {d.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ---------- layout pieces ----------

export function AppBar({ title, sub, back = true, actions }) {
  return (
    <header class="appbar">
      {back && (
        <button class="icon-btn" aria-label="رجوع" onClick={() => nav.back()}>
          <Icon name="back" size={22} />
        </button>
      )}
      <div class="appbar-title">
        <h1>{title}</h1>
        {sub && <div class="appbar-sub">{sub}</div>}
      </div>
      <div class="appbar-actions">{actions}</div>
    </header>
  );
}

export function Sheet({ open, onClose, title, children, footer, wide }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (!open) return null;
  return (
    <div class="scrim sheet-scrim" onClick={onClose}>
      <div class={'sheet' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div class="sheet-head">
          <h2>{title}</h2>
          <button class="icon-btn" aria-label="إغلاق" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div class="sheet-body">{children}</div>
        {footer && <div class="sheet-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, hint, children, class: cls = '' }) {
  return (
    <label class={'field ' + cls}>
      <span class="field-label">{label}</span>
      {children}
      {hint && <span class="field-hint">{hint}</span>}
    </label>
  );
}

export function NumInput({ value, onInput, placeholder = '0', id, autoFocus, ...rest }) {
  return (
    <input
      id={id}
      class="input num"
      inputMode="decimal"
      dir="ltr"
      placeholder={placeholder}
      value={value ?? ''}
      autoFocus={autoFocus}
      onInput={(e) => onInput(normalizeDigits(e.currentTarget.value).replace(/[^\d.\-]/g, ''))}
      onFocus={(e) => e.currentTarget.select()}
      {...rest}
    />
  );
}

export function Chips({ options, value, onChange, multi = false, small = false }) {
  const sel = (o) => (multi ? value.includes(o) : value === o);
  return (
    <div class={'chips' + (small ? ' small' : '')} role="group">
      {options.map((o) => {
        const id = typeof o === 'string' ? o : o.id;
        const label = typeof o === 'string' ? o : o.label;
        return (
          <button
            type="button"
            key={id}
            class={'chip' + (sel(id) ? ' on' : '')}
            aria-pressed={sel(id)}
            onClick={() => (multi ? onChange(sel(id) ? value.filter((x) => x !== id) : [...value, id]) : onChange(id))}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

export function StatusPill({ status, small }) {
  const s = STATUS[status];
  if (!s) return null;
  return (
    <span class={'pill tone-' + s.tone + (small ? ' small' : '')}>
      <Icon name={s.icon} size={small ? 13 : 15} stroke={2.2} />
      {small ? s.short : s.label}
    </span>
  );
}

export function Empty({ icon = 'inbox', title, text, action }) {
  return (
    <div class="empty">
      <div class="empty-ic">
        <Icon name={icon} size={28} />
      </div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function SearchBar({ value, onInput, placeholder = 'بحث…', onScan, autoFocus }) {
  const ref = useRef();
  return (
    <div class="search">
      <Icon name="search" size={18} />
      <input
        ref={ref}
        id="search"
        type="search"
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onInput={(e) => onInput(e.currentTarget.value)}
      />
      {value && (
        <button class="icon-btn sm" aria-label="مسح البحث" onClick={() => (onInput(''), ref.current?.focus())}>
          <Icon name="x" size={16} />
        </button>
      )}
      {onScan && (
        <button class="icon-btn sm" aria-label="مسح باركود" onClick={onScan}>
          <Icon name="scan" size={18} />
        </button>
      )}
    </div>
  );
}

export function Section({ title, action, children, class: cls = '' }) {
  return (
    <section class={'section ' + cls}>
      {(title || action) && (
        <div class="section-head">
          <h2>{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function KV({ k, v, ltr }) {
  if (v === '' || v == null) return null;
  return (
    <div class="kv">
      <span class="k">{k}</span>
      <span class={'v' + (ltr ? ' ltr' : '')}>{v}</span>
    </div>
  );
}

export function Segmented({ options, value, onChange }) {
  return (
    <div class="seg" role="tablist">
      {options.map((o) => (
        <button key={o.id} type="button" role="tab" aria-selected={value === o.id} class={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
