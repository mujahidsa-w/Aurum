import { ImagePlus } from 'lucide-react';
import { useRef, type CSSProperties } from 'react';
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

export function Logo({ size = 28, wordmark = false }: { size?: number; wordmark?: boolean }) {
  return (
    <span className="logo">
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden={wordmark || undefined} role={wordmark ? undefined : 'img'} aria-label={wordmark ? undefined : 'Vexo'}>
        <defs>
          <linearGradient id="vx-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ff9a5a" />
            <stop offset="0.55" stopColor="#ff5f6d" />
            <stop offset="1" stopColor="#7b5cff" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="18" fill="url(#vx-bg)" />
        <path d="M17 19h8.5L32 35.5 38.5 19H47L35.6 46h-7.2z" fill="#fff" />
        <path d="M38.5 19H47l-4.2 10z" fill="#fff" opacity="0.55" />
      </svg>
      {wordmark ? <span className="logo-word">Vexo</span> : null}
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
