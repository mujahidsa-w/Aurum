import { Gamepad2, Moon, Sparkles, Star } from 'lucide-react';
import type { CSSProperties } from 'react';
import { itemById } from '../data/economy';
import type { UserProfile } from '../data/types';
import { prefs } from '../lib/prefs';
import { Tip } from './ui';

const ICONS = { moon: Moon, gamepad: Gamepad2, star: Star, sparkles: Sparkles };
const BADGE_COLORS: Record<string, string> = { moon: '#9fb4ff', gamepad: '#4fe0a6', star: '#f5c451', sparkles: '#ff8a4c' };

/** The name colour a user bought, if any. */
export function nameColorOf(u: UserProfile | null | undefined) {
  return itemById(u?.cosmetics?.name)?.color;
}

/** CSS variables for an avatar ring a user bought. */
export function frameVars(u: UserProfile | null | undefined): CSSProperties | undefined {
  const f = itemById(u?.cosmetics?.frame);
  return f?.colors ? ({ '--fa': f.colors[0], '--fb': f.colors[1] } as CSSProperties) : undefined;
}

/** CSS variables for a profile background theme a user bought. */
export function themeVars(u: UserProfile | null | undefined): CSSProperties | undefined {
  const th = itemById(u?.cosmetics?.theme);
  return th?.colors ? ({ '--pa': th.colors[0], '--pb': th.colors[1] } as CSSProperties) : undefined;
}

export function itemName(id: string) {
  const it = itemById(id);
  if (!it) return '';
  return prefs.get().locale === 'ar' ? it.ar : it.en;
}

export function BadgeIcon({ id, size = 14 }: { id: string | null | undefined; size?: number }) {
  const it = itemById(id);
  if (!it || it.type !== 'badge' || !it.icon) return null;
  const Icon = ICONS[it.icon];
  return (
    <Tip label={itemName(it.id)}>
      <span className="badge-icon" style={{ color: BADGE_COLORS[it.icon] }} aria-label={itemName(it.id)} role="img">
        <Icon size={size} />
      </span>
    </Tip>
  );
}
