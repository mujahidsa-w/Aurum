import { ImagePlus } from 'lucide-react';
import { useId, useRef, type CSSProperties } from 'react';
import { usePresence } from '../data/session';
import type { Presence, UserProfile } from '../data/types';
import { t } from '../lib/i18n';
import { effectOf, frameVars } from './Cosmetics';

const HUES = [18, 32, 152, 172, 196, 212, 262, 292, 330, 356];

export function hueFor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return HUES[h % HUES.length];
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = Array.from(parts[0] ?? '?')[0] ?? '?';
  const second = parts.length > 1 ? Array.from(parts[1])[0] ?? '' : '';
  return (first + second).toUpperCase();
}

export function StatusDot({ presence, size = 10 }: { presence: Presence; size?: number }) {
  return <span className={`status-dot status-${presence}`} style={{ '--dot': `${size}px` } as CSSProperties} aria-label={t(`status.${presence === 'offline' ? 'offline' : presence}` as never)} role="img" />;
}

export function Avatar({
  user,
  size = 40,
  status,
  className,
  fallbackId,
  name,
  src,
  noFrame,
}: {
  user?: UserProfile | null;
  size?: number;
  status?: boolean;
  className?: string;
  fallbackId?: string;
  name?: string;
  src?: string | null;
  noFrame?: boolean;
}) {
  const presence = usePresence(user);
  const id = user?.id ?? fallbackId ?? 'x';
  const label = name ?? user?.displayName ?? '';
  const img = src !== undefined ? src : user?.avatar;
  const dot = Math.max(8, Math.round(size * 0.3));
  const ring = size >= 28 && !noFrame ? frameVars(user) : undefined;
  const fx = size >= 28 && !noFrame ? effectOf(user) : null;
  // Only a live status gets a dot: offline people have none.
  const showDot = !!status && presence !== 'offline';
  return (
    <span
      className={['avatar', showDot && 'has-status', ring && 'has-frame', fx?.className, className].filter(Boolean).join(' ')}
      style={{ '--size': `${size}px`, '--hue': hueFor(id), '--cut': `${dot / 2 + 2}px`, ...ring, ...fx?.style } as CSSProperties}
    >
      <span className="avatar-img" aria-hidden={!!label || undefined}>
        {img ? <img src={img} alt="" draggable={false} /> : <span className="avatar-initials">{user ? initials(label) : ''}</span>}
      </span>
      {showDot ? <StatusDot presence={presence} size={dot} /> : null}
    </span>
  );
}

export function GroupAvatar({ ids, size = 32, icon, name }: { ids: string[]; size?: number; icon?: string | null; name: string }) {
  return (
    <span className="avatar group-avatar" style={{ '--size': `${size}px`, '--hue': hueFor(ids.join('')) } as CSSProperties}>
      <span className="avatar-img">{icon ? <img src={icon} alt="" /> : <span className="avatar-initials">{initials(name || '#')}</span>}</span>
    </span>
  );
}

export function ServerIcon({ name, icon, id, size = 48 }: { name: string; icon: string | null; id: string; size?: number }) {
  const abbr = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => Array.from(w)[0])
    .join('');
  return (
    <span className="server-icon" style={{ '--size': `${size}px`, '--hue': hueFor(id) } as CSSProperties}>
      {icon ? <img src={icon} alt="" draggable={false} /> : <span className="server-abbr">{abbr || '?'}</span>}
    </span>
  );
}

/** The VIBE mark: a figure with raised arms that is also a V, on the VIBE gradient.
 * `mono` draws the mark alone in the current colour. */
export function Logo({ size = 28, wordmark = false, mono = false }: { size?: number; wordmark?: boolean; mono?: boolean }) {
  const id = useId().replace(/:/g, '');
  return (
    <span className="logo">
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden={wordmark || undefined} role={wordmark ? undefined : 'img'} aria-label={wordmark ? undefined : 'VIBE'}>
        {mono ? null : (
          <>
            <defs>
              <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#ffa62b" />
                <stop offset=".5" stopColor="#ff5722" />
                <stop offset="1" stopColor="#ff1f6a" />
              </linearGradient>
              <radialGradient id={`${id}h`} cx=".25" cy="0" r="1">
                <stop offset="0" stopColor="#fff" stopOpacity=".28" />
                <stop offset=".6" stopColor="#fff" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="64" height="64" rx="19" fill={`url(#${id}g)`} />
            <rect width="64" height="64" rx="19" fill={`url(#${id}h)`} />
          </>
        )}
        <path d="M13 23c5.5 0 7.5 3 10 9.5S27.5 47 32 47s6.5-8 9-14.5S45.5 23 51 23" fill="none" stroke={mono ? 'currentColor' : '#fff'} strokeWidth="7.5" strokeLinecap="round" />
        <circle cx="32" cy="19" r="5" fill={mono ? 'currentColor' : '#fff'} />
      </svg>
      {wordmark ? <span className="logo-word">VIBE</span> : null}
    </span>
  );
}

export function ImagePick({
  value,
  onPick,
  onClear,
  shape = 'circle',
  size = 96,
  label,
  fallback,
}: {
  value: string | null;
  onPick: (file: File) => void;
  onClear?: () => void;
  shape?: 'circle' | 'square' | 'wide';
  size?: number;
  label?: string;
  fallback?: React.ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="image-pick-wrap">
      <button
        type="button"
        className={`image-pick image-pick-${shape}`}
        style={{ '--size': `${size}px` } as CSSProperties}
        onClick={() => input.current?.click()}
        aria-label={label ?? t('c.upload')}
      >
        {value ? <img src={value} alt="" /> : fallback ?? <ImagePlus size={Math.round(size / 3.2)} aria-hidden />}
        <span className="image-pick-hover">{label ?? t('c.upload')}</span>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onPick(f);
          e.target.value = '';
        }}
      />
      {value && onClear ? (
        <button type="button" className="btn btn-link btn-sm" onClick={onClear}>
          {t('c.removeImage')}
        </button>
      ) : null}
    </div>
  );
}
