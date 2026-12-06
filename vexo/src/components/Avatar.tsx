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

/** The VIBE mark: a winged V under a small crown, in VIBE orange, on a dark tile with a
 * lit orange edge. `bare` draws the V without its tile; `mono` in the current colour. */
export function Logo({ size = 28, wordmark = false, bare = false, mono = false }: { size?: number; wordmark?: boolean; bare?: boolean; mono?: boolean }) {
  const id = useId().replace(/:/g, '');
  const fill = mono ? 'currentColor' : `url(#${id}g)`;
  const tile = !bare && !mono;
  return (
    <span className="logo">
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden={wordmark || undefined} role={wordmark ? undefined : 'img'} aria-label={wordmark ? undefined : 'VIBE'}>
        {mono ? null : (
          <defs>
            <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ffb040" />
              <stop offset=".45" stopColor="#ff8a00" />
              <stop offset="1" stopColor="#ff3d00" />
            </linearGradient>
            <linearGradient id={`${id}d`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ff6a00" />
              <stop offset="1" stopColor="#c42a00" />
            </linearGradient>
            <linearGradient id={`${id}e`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ffa040" />
              <stop offset="1" stopColor="#ff3d00" />
            </linearGradient>
            <radialGradient id={`${id}t`} cx=".5" cy=".3" r=".8">
              <stop offset="0" stopColor="#22160f" />
              <stop offset="1" stopColor="#080808" />
            </radialGradient>
          </defs>
        )}
        {tile ? <rect x="1" y="1" width="62" height="62" rx="17" fill={`url(#${id}t)`} stroke={`url(#${id}e)`} strokeWidth="1.6" /> : null}
        <g transform={tile ? 'translate(32 32) scale(.84) translate(-32 -31)' : 'translate(0 1)'}>
          <path d="M6 20.5Q15 19.5 22.5 24L32 45.5 41.5 24Q49 19.5 58 20.5L35.5 55h-7Z" fill={fill} />
          {mono ? null : <path d="M6 20.5Q15 19.5 22.5 24L32 45.5 28.5 55Z" fill={`url(#${id}d)`} />}
          <path d="M24.5 19.5 26.5 9.5l4 5L32 7l1.5 7.5 4-5 2 10Z" fill={fill} />
          <path d="M25 21.5h14" stroke={fill} strokeWidth="2.4" strokeLinecap="round" />
        </g>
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
