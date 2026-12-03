import { sfx } from '../lib/sfx';
import { Loader2, X } from 'lucide-react';
import {
  forwardRef,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { t, useT } from '../lib/i18n';
import { createStore } from '../lib/store';
import { haptic } from '../lib/haptics';

// ---------- Button ----------
type BtnVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'link' | 'success';
interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: BtnVariant;
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  block?: boolean;
}
export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button(
  { variant = 'primary', size = 'md', loading, block, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={['btn', `btn-${variant}`, `btn-${size}`, block && 'btn-block', loading && 'is-loading', className].filter(Boolean).join(' ')}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Loader2 className="btn-spin" size={16} aria-hidden /> : null}
      <span className="btn-label">{children}</span>
    </button>
  );
});

export function IconButton({ label, children, className, active, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <Tip label={label}>
      <button type="button" className={['icon-btn', active && 'is-active', className].filter(Boolean).join(' ')} aria-label={label} aria-pressed={active} {...rest}>
        {children}
      </button>
    </Tip>
  );
}

// ---------- Fields ----------
interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string | null;
  lead?: ReactNode;
}
export const Field = forwardRef<HTMLInputElement, FieldProps>(function Field({ label, hint, error, lead, id, className, ...rest }, ref) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <div className={['field', error && 'has-error', className].filter(Boolean).join(' ')}>
      {label ? (
        <label className="field-label" htmlFor={fid}>
          {label}
          {rest.required ? null : null}
        </label>
      ) : null}
      <div className="input-wrap">
        {lead ? <span className="input-prefix">{lead}</span> : null}
        <input ref={ref} id={fid} className="input" aria-invalid={!!error || undefined} aria-describedby={error || hint ? `${fid}-d` : undefined} {...rest} />
      </div>
      {error ? (
        <p className="field-error" id={`${fid}-d`} role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="field-hint" id={`${fid}-d`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
});

export const TextArea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string; hint?: string; error?: string | null; count?: number }>(
  function TextArea({ label, hint, error, id, count, ...rest }, ref) {
    const auto = useId();
    const fid = id ?? auto;
    const len = typeof rest.value === 'string' ? rest.value.length : 0;
    return (
      <div className={['field', error && 'has-error'].filter(Boolean).join(' ')}>
        {label ? (
          <label className="field-label" htmlFor={fid}>
            {label}
          </label>
        ) : null}
        <textarea ref={ref} id={fid} className="input textarea" aria-invalid={!!error || undefined} {...rest} />
        <div className="field-foot">
          {error ? <p className="field-error">{error}</p> : hint ? <p className="field-hint">{hint}</p> : <span />}
          {count ? (
            <span className="field-count" aria-live="polite">
              {count - len}
            </span>
          ) : null}
        </div>
      </div>
    );
  },
);

export function Switch({ checked, onChange, label, sub, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; sub?: string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className={['switch-row', disabled && 'is-disabled'].filter(Boolean).join(' ')}>
      <div className="switch-text">
        <label htmlFor={id} className="switch-label">
          {label}
        </label>
        {sub ? <p className="switch-sub">{sub}</p> : null}
      </div>
      <button id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} className="switch" onClick={() => {
          haptic('select');
          onChange(!checked);
        }}>
        <span className="switch-thumb" />
      </button>
    </div>
  );
}

// ---------- Layers / portal ----------
export function Portal({ children }: { children: ReactNode }) {
  return createPortal(children, document.body);
}

function useFocusTrap(ref: React.RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const el = ref.current;
    if (!el) return;
    const prev = document.activeElement as HTMLElement | null;
    const focusables = () =>
      Array.from(el.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])')).filter(
        (n) => n.offsetParent !== null,
      );
    const first = el.querySelector<HTMLElement>('[data-autofocus]') ?? focusables()[0];
    requestAnimationFrame(() => first?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const list = focusables();
      if (!list.length) return;
      const i = list.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && (i <= 0 || i === -1)) {
        e.preventDefault();
        list[list.length - 1].focus();
      } else if (!e.shiftKey && i === list.length - 1) {
        e.preventDefault();
        list[0].focus();
      }
    };
    el.addEventListener('keydown', onKey);
    return () => {
      el.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [active, ref]);
}

let modalDepth = 0;
export function Modal({
  open,
  onClose,
  title,
  sub,
  children,
  footer,
  size = 'md',
  className,
  bare,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'full';
  className?: string;
  bare?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [depth, setDepth] = useState(0);
  useFocusTrap(ref, open);
  useEffect(() => {
    if (!open) return;
    modalDepth++;
    setDepth(modalDepth);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && modalDepth === depthRef.current) {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      modalDepth--;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const depthRef = useRef(0);
  depthRef.current = depth;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  if (!open) return null;
  const titleId = `modal-title-${depth}`;
  return (
    <Portal>
      <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={title ? titleId : undefined} className={['modal', `modal-${size}`, bare && 'modal-bare', className].filter(Boolean).join(' ')}>
          {bare ? (
            children
          ) : (
            <>
              <button type="button" className="modal-x icon-btn" onClick={onClose} aria-label={t('c.close')}>
                <X size={20} />
              </button>
              {title ? (
                <header className="modal-head">
                  <h2 id={titleId} className="modal-title">
                    {title}
                  </h2>
                  {sub ? <p className="modal-sub">{sub}</p> : null}
                </header>
              ) : null}
              <div className="modal-body">{children}</div>
              {footer ? <footer className="modal-foot">{footer}</footer> : null}
            </>
          )}
        </div>
      </div>
    </Portal>
  );
}

// ---------- Confirm ----------
interface ConfirmReq {
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
}
const confirm$ = createStore<ConfirmReq | null>(null);
export function confirmDialog(opts: Omit<ConfirmReq, 'resolve'>) {
  return new Promise<boolean>((resolve) => confirm$.set({ ...opts, resolve }));
}
function ConfirmHost() {
  const req = confirm$.use();
  const tt = useT();
  const close = (ok: boolean) => {
    req?.resolve(ok);
    confirm$.set(null);
  };
  return (
    <Modal
      open={!!req}
      onClose={() => close(false)}
      size="sm"
      title={req?.title}
      footer={
        <>
          <Button variant="ghost" onClick={() => close(false)}>
            {tt('c.cancel')}
          </Button>
          <Button variant={req?.danger ? 'danger' : 'primary'} onClick={() => close(true)} data-autofocus>
            {req?.confirmLabel ?? tt('c.confirm')}
          </Button>
        </>
      }
    >
      {req?.body ? <div className="confirm-body">{req.body}</div> : null}
    </Modal>
  );
}

// ---------- Toasts ----------
interface ToastItem {
  id: number;
  text: string;
  tone: 'info' | 'error' | 'success';
}
const toasts$ = createStore<ToastItem[]>([]);
let toastId = 0;
export function toast(text: string, tone: ToastItem['tone'] = 'info') {
  if (tone !== 'info') sfx(tone);
  const id = ++toastId;
  toasts$.set((l) => [...l.slice(-3), { id, text, tone }]);
  setTimeout(() => toasts$.set((l) => l.filter((x) => x.id !== id)), tone === 'error' ? 6000 : 3500);
}
export function toastError(e: unknown) {
  const code = (e as { code?: string })?.code ?? '';
  if (code.includes('permission-denied')) toast(t('err.permission'), 'error');
  else if (code.includes('unavailable')) toast(t('err.offline'), 'error');
  else toast(t('c.error'), 'error');
  console.error(e);
}
function ToastHost() {
  const list = toasts$.use();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((x) => (
        <div key={x.id} className={`toast toast-${x.tone}`}>
          {x.text}
        </div>
      ))}
    </div>
  );
}

// ---------- Context menu ----------
export interface MenuItem {
  label?: string;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  checked?: boolean;
  hint?: string;
  color?: string;
  separator?: boolean;
  keepOpen?: boolean;
  onSelect?: (e: React.MouseEvent | React.KeyboardEvent) => void;
}
interface MenuState {
  x: number;
  y: number;
  items: MenuItem[];
  anchor?: DOMRect;
  align?: 'start' | 'end';
}
const menu$ = createStore<MenuState | null>(null);
export function openMenu(e: { clientX: number; clientY: number; preventDefault?: () => void } | DOMRect, items: MenuItem[], align: 'start' | 'end' = 'start') {
  if ('preventDefault' in e && e.preventDefault) e.preventDefault();
  const visible = items.filter(Boolean);
  if (e instanceof DOMRect) menu$.set({ x: e.left, y: e.bottom + 6, items: visible, anchor: e, align });
  else menu$.set({ x: e.clientX, y: e.clientY, items: visible });
}
export const closeMenu = () => menu$.set(null);

function MenuHost() {
  const m = menu$.use();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [focus, setFocus] = useState(-1);
  useLayoutEffect(() => {
    if (!m || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const rtl = document.documentElement.dir === 'rtl';
    let left = m.x;
    if (m.anchor) left = m.align === 'end' ? m.anchor.right - r.width : m.anchor.left;
    if (rtl && !m.anchor) left = m.x - r.width;
    let top = m.y;
    left = Math.max(8, Math.min(left, window.innerWidth - r.width - 8));
    if (top + r.height > window.innerHeight - 8) top = Math.max(8, (m.anchor ? m.anchor.top - 6 : m.y) - r.height);
    setPos({ left, top });
    setFocus(-1);
  }, [m]);
  useEffect(() => {
    if (!m) return;
    const close = (e: Event) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      menu$.set(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        menu$.set(null);
      }
    };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [m]);
  useEffect(() => {
    if (m && pos) ref.current?.focus();
  }, [m, pos]);
  if (!m) return null;
  const actionable = m.items.map((it, i) => (!it.separator && !it.disabled ? i : -1)).filter((i) => i >= 0);
  const run = (it: MenuItem, e: React.MouseEvent | React.KeyboardEvent) => {
    if (it.disabled || it.separator) return;
    if (!it.keepOpen) menu$.set(null);
    it.onSelect?.(e);
  };
  return (
    <Portal>
      <div
        ref={ref}
        className="menu"
        role="menu"
        tabIndex={-1}
        style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: -9999 }}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const cur = actionable.indexOf(focus);
            const next = e.key === 'ArrowDown' ? actionable[(cur + 1) % actionable.length] : actionable[(cur - 1 + actionable.length) % actionable.length];
            setFocus(next ?? -1);
          } else if ((e.key === 'Enter' || e.key === ' ') && focus >= 0) {
            e.preventDefault();
            run(m.items[focus], e);
          }
        }}
      >
        {m.items.map((it, i) =>
          it.separator ? (
            <div key={i} className="menu-sep" role="separator" />
          ) : (
            <button
              key={i}
              type="button"
              role={it.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'}
              aria-checked={it.checked}
              className={['menu-item', it.danger && 'is-danger', focus === i && 'is-focus'].filter(Boolean).join(' ')}
              disabled={it.disabled}
              onMouseEnter={() => setFocus(i)}
              onClick={(e) => run(it, e)}
              style={it.color ? ({ '--item-color': it.color } as React.CSSProperties) : undefined}
            >
              <span className="menu-label">{it.label}</span>
              {it.hint ? <span className="menu-hint">{it.hint}</span> : null}
              {it.checked !== undefined ? <span className={it.checked ? 'menu-check is-on' : 'menu-check'} aria-hidden /> : it.icon ? <span className="menu-icon">{it.icon}</span> : null}
            </button>
          ),
        )}
      </div>
    </Portal>
  );
}

// ---------- Popover ----------
interface PopState {
  anchor: DOMRect;
  content: ReactNode;
  side: 'right' | 'left' | 'top' | 'bottom';
  align?: 'start' | 'end' | 'center';
  key: number;
}
const pop$ = createStore<PopState | null>(null);
let popKey = 0;
export function openPopover(anchor: Element | DOMRect, content: ReactNode, side: PopState['side'] = 'right', align: PopState['align'] = 'start') {
  const rect = anchor instanceof Element ? anchor.getBoundingClientRect() : anchor;
  pop$.set({ anchor: rect, content, side, align, key: ++popKey });
}
export const closePopover = () => pop$.set(null);
export const usePopoverOpen = () => pop$.use((p) => !!p);

function PopoverHost() {
  const p = pop$.use();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    setPos(null);
  }, [p?.key]);
  useLayoutEffect(() => {
    if (!p || !ref.current || pos) return;
    const r = ref.current.getBoundingClientRect();
    const rtl = document.documentElement.dir === 'rtl';
    let side = p.side;
    if (rtl && side === 'right') side = 'left';
    else if (rtl && side === 'left') side = 'right';
    const a = p.anchor;
    let left = 0;
    let top = 0;
    if (side === 'right') {
      left = a.right + 10;
      if (left + r.width > window.innerWidth - 8) left = a.left - r.width - 10;
    } else if (side === 'left') {
      left = a.left - r.width - 10;
      if (left < 8) left = a.right + 10;
    } else {
      left = p.align === 'end' ? a.right - r.width : p.align === 'center' ? a.left + a.width / 2 - r.width / 2 : a.left;
    }
    if (side === 'right' || side === 'left') top = p.align === 'end' ? a.bottom - r.height : a.top;
    else if (side === 'top') top = a.top - r.height - 10;
    else top = a.bottom + 10;
    if (side === 'top' && top < 8) top = a.bottom + 10;
    if (side === 'bottom' && top + r.height > window.innerHeight - 8) top = a.top - r.height - 10;
    left = Math.max(8, Math.min(left, window.innerWidth - r.width - 8));
    top = Math.max(8, Math.min(top, window.innerHeight - r.height - 8));
    setPos({ left, top });
  });
  useEffect(() => {
    if (!p) return;
    const onDown = (e: Event) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      if (e.target instanceof Element && e.target.closest('.menu,.modal-backdrop')) return;
      pop$.set(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.menu')) {
        e.stopPropagation();
        pop$.set(null);
      }
    };
    const t1 = setTimeout(() => window.addEventListener('pointerdown', onDown, true), 0);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', closePopover);
    return () => {
      clearTimeout(t1);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', closePopover);
    };
  }, [p]);
  if (!p) return null;
  return (
    <Portal>
      <div ref={ref} key={p.key} className="popover" style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: -9999, visibility: 'hidden' }}>
        {p.content}
      </div>
    </Portal>
  );
}

// ---------- Tooltip ----------
interface TipState {
  rect: DOMRect;
  label: string;
  side: 'top' | 'right' | 'bottom' | 'left';
}
const tip$ = createStore<TipState | null>(null);
let tipTimer: ReturnType<typeof setTimeout> | null = null;
let lastTipHide = 0;

export function Tip({ label, children, side = 'top' }: { label: string; children: React.ReactElement; side?: TipState['side'] }) {
  const show = (el: HTMLElement) => {
    if (tipTimer) clearTimeout(tipTimer);
    const warm = Date.now() - lastTipHide < 400;
    tipTimer = setTimeout(() => tip$.set({ rect: el.getBoundingClientRect(), label, side }), warm ? 0 : 450);
  };
  const hide = () => {
    if (tipTimer) clearTimeout(tipTimer);
    if (tip$.get()) lastTipHide = Date.now();
    tip$.set(null);
  };
  return (
    <span
      className="tip-anchor"
      onPointerEnter={(e) => e.pointerType === 'mouse' && show(e.currentTarget)}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={(e) => e.currentTarget.matches(':focus-within') && (e.target as HTMLElement).matches(':focus-visible') && show(e.currentTarget)}
      onBlur={hide}
    >
      {children}
    </span>
  );
}

function TipHost() {
  const tip = tip$.use();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    if (!tip || !ref.current) {
      setPos(null);
      return;
    }
    const r = ref.current.getBoundingClientRect();
    const rtl = document.documentElement.dir === 'rtl';
    let side = tip.side;
    if (rtl && side === 'right') side = 'left';
    else if (rtl && side === 'left') side = 'right';
    const a = tip.rect;
    let left = a.left + a.width / 2 - r.width / 2;
    let top = a.top - r.height - 8;
    if (side === 'bottom') top = a.bottom + 8;
    if (side === 'right') {
      left = a.right + 10;
      top = a.top + a.height / 2 - r.height / 2;
    }
    if (side === 'left') {
      left = a.left - r.width - 10;
      top = a.top + a.height / 2 - r.height / 2;
    }
    if (top < 6) top = a.bottom + 8;
    left = Math.max(6, Math.min(left, window.innerWidth - r.width - 6));
    setPos({ left, top });
  }, [tip]);
  useEffect(() => {
    const hide = () => tip$.set(null);
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, []);
  if (!tip) return null;
  return (
    <Portal>
      <div ref={ref} className="tooltip" role="tooltip" style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: -9999 }}>
        {tip.label}
      </div>
    </Portal>
  );
}

// ---------- Bottom sheet (touch screens) ----------
const sheet$ = createStore<{ content: ReactNode; key: number } | null>(null);
let sheetKey = 0;
export function openSheet(content: ReactNode) {
  sheet$.set({ content, key: ++sheetKey });
}
export const closeSheet = () => sheet$.set(null);

function SheetHost() {
  const sh = sheet$.use();
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; dy: number } | null>(null);
  useFocusTrap(panel, !!sh);
  useEffect(() => {
    if (!sh) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeSheet();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [sh]);
  if (!sh) return null;
  const move = (dy: number) => {
    if (panel.current) panel.current.style.transform = dy > 0 ? `translateY(${dy}px)` : '';
  };
  return (
    <Portal>
      <div className="sheet-backdrop" onPointerDown={(e) => e.target === e.currentTarget && closeSheet()}>
        <div ref={panel} key={sh.key} className="sheet" role="dialog" aria-modal="true" tabIndex={-1} data-autofocus>
          <div
            className="sheet-grip"
            onPointerDown={(e) => {
              drag.current = { y: e.clientY, dy: 0 };
              (e.target as Element).setPointerCapture?.(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              drag.current.dy = Math.max(0, e.clientY - drag.current.y);
              move(drag.current.dy);
            }}
            onPointerUp={() => {
              const d = drag.current;
              drag.current = null;
              if (d && d.dy > 70) closeSheet();
              else move(0);
            }}
          >
            <span />
          </div>
          <div className="sheet-body">{sh.content}</div>
        </div>
      </div>
    </Portal>
  );
}

export function SheetGroup({ children }: { children: ReactNode }) {
  return <div className="sheet-group">{children}</div>;
}

export function SheetItem({ icon, label, onSelect, danger, chevron }: { icon: ReactNode; label: string; onSelect: () => void; danger?: boolean; chevron?: boolean }) {
  return (
    <button type="button" className={['sheet-item', danger && 'is-danger'].filter(Boolean).join(' ')} onClick={onSelect}>
      <span className="sheet-item-icon" aria-hidden>
        {icon}
      </span>
      <span className="sheet-item-label">{label}</span>
      {chevron ? <span className="sheet-item-chev" aria-hidden>›</span> : null}
    </button>
  );
}

export const isTouch = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

export function Layers() {
  return (
    <>
      <SheetHost />
      <PopoverHost />
      <MenuHost />
      <ConfirmHost />
      <TipHost />
      <ToastHost />
    </>
  );
}

// ---------- Misc ----------
export function Spinner({ size = 20 }: { size?: number }) {
  return <Loader2 className="spin" size={size} aria-label={t('c.loading')} />;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(t('c.copied'), 'success');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    toast(t('c.copied'), 'success');
  }
}

export function useAutoResize(ref: React.RefObject<HTMLTextAreaElement | null>, value: string, max = 320) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = Math.min(el.scrollHeight, max) + 'px';
    el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden';
  }, [ref, value, max]);
}
