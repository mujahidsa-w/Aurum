// Badges that grow with you: level, best streak and time on Vexo. Each one climbs
// iron → bronze → silver → gold → diamond → mythic; from gold up they shine.
import { Flame, ShieldCheck, Trophy } from 'lucide-react';
import type { CSSProperties } from 'react';
import { levelOf } from '../data/economy';
import type { UserProfile } from '../data/types';
import { t, useT, type Key } from '../lib/i18n';
import { toast } from './ui';

export type Track = 'level' | 'streak' | 'veteran';
export const TRACKS: Track[] = ['level', 'streak', 'veteran'];
/** Where each tier starts (tier 1 = iron … tier 6 = mythic). */
export const STEPS: Record<Track, number[]> = {
  level: [2, 5, 10, 20, 35, 50],
  streak: [3, 7, 14, 30, 60, 100],
  veteran: [7, 30, 90, 180, 365, 730],
};
export const TOP_TIER = 6;
const ICONS = { level: Trophy, streak: Flame, veteran: ShieldCheck } as const;

export function valueOf(user: UserProfile, track: Track, now = Date.now()) {
  if (track === 'level') return levelOf(user.xp).level;
  if (track === 'streak') return Math.max(user.bestStreak ?? 0, user.streak ?? 0);
  return user.createdAt ? Math.max(0, Math.floor((now - user.createdAt) / 86400000)) : 0;
}

export function rankOf(user: UserProfile, track: Track, now = Date.now()) {
  const value = valueOf(user, track, now);
  const steps = STEPS[track];
  const tier = steps.filter((s) => value >= s).length;
  const from = tier ? steps[tier - 1] : 0;
  const next = tier < TOP_TIER ? steps[tier] : null;
  const progress = next === null ? 1 : Math.min(1, Math.max(0, (value - from) / (next - from)));
  return { track, value, tier, next, progress };
}

export const ranksOf = (user: UserProfile, now = Date.now()) => TRACKS.map((tr) => rankOf(user, tr, now));

/** One badge: a cut gem in its tier's colours with the track's sign on it. */
export function RankMedal({ track, tier, size = 28, label }: { track: Track; tier: number; size?: number; label?: string }) {
  const Icon = ICONS[track];
  return (
    <span className={`rank rank-t${tier}`} style={{ '--s': `${size}px` } as CSSProperties} role={label ? 'img' : undefined} aria-label={label} title={label} aria-hidden={label ? undefined : true}>
      <span className="rank-gem">
        <Icon aria-hidden strokeWidth={2.4} />
      </span>
      {tier >= 5 ? <i className="rank-spark" aria-hidden /> : null}
    </span>
  );
}

/** On a profile card: the badges someone has earned. */
export function RankRow({ user }: { user: UserProfile }) {
  const t = useT();
  const earned = ranksOf(user).filter((r) => r.tier > 0);
  if (!earned.length) return null;
  return (
    <div className="rank-row">
      {earned.map((r) => (
        <RankMedal key={r.track} track={r.track} tier={r.tier} size={30} label={`${t(`rk.${r.track}` as Key)}: ${t(`rk.t${r.tier}` as Key)} · ${valueText(t, r.track, r.value)}`} />
      ))}
    </div>
  );
}

type T = ReturnType<typeof useT>;
function valueText(t: T, track: Track, n: number) {
  return t(`rk.${track}V` as Key, { n });
}

/** Your own page: every badge, what it is now and how far to the next one. */
export function RankList({ user }: { user: UserProfile }) {
  const t = useT();
  return (
    <section className="me-card me-wide rank-list" aria-label={t('rk.title')}>
      <span className="me-card-label">{t('rk.title')}</span>
      <p className="rank-sub">{t('rk.sub')}</p>
      {ranksOf(user).map((r) => (
        <div key={r.track} className="rank-item">
          <RankMedal track={r.track} tier={r.tier} size={46} />
          <div className="rank-info">
            <div className="rank-line">
              <strong>{t(`rk.${r.track}` as Key)}</strong>
              <span className={`rank-tier rank-t${r.tier}`}>{t(`rk.t${r.tier}` as Key)}</span>
            </div>
            <span className="rank-value">{valueText(t, r.track, r.value)}</span>
            <span className={`rank-bar rank-to${Math.min(TOP_TIER, r.tier + 1)}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(r.progress * 100)}>
              <i style={{ width: `${Math.round(r.progress * 100)}%` }} />
            </span>
            <span className="rank-next">
              {r.next === null ? t('rk.max') : t(r.track === 'level' ? 'rk.nextLevel' : 'rk.nextDays', { tier: t(`rk.t${r.tier + 1}` as Key), n: r.next })}
            </span>
          </div>
        </div>
      ))}
    </section>
  );
}

/** Cheer when one of your badges moves up. The first look only remembers where they are. */
export function cheerRanks(me: UserProfile) {
  const key = `vexo.ranks.${me.id}`;
  const now = ranksOf(me).map((r) => r.tier);
  let before: number[] | null = null;
  try {
    before = JSON.parse(localStorage.getItem(key) || 'null');
    localStorage.setItem(key, JSON.stringify(now));
  } catch {
    return;
  }
  if (!Array.isArray(before)) return;
  TRACKS.forEach((tr, i) => {
    if (now[i] > (before![i] ?? 0)) toast(t('rk.up', { track: t(`rk.${tr}` as Key), tier: t(`rk.t${now[i]}` as Key) }), 'success');
  });
}
