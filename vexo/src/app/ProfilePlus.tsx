// Profile 2.0: level, badges and favourite games.
import { Flame, Gamepad2, Sparkles, X } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { levelOf, today } from '../data/economy';
import type { UserProfile } from '../data/types';
import { useT } from '../lib/i18n';
import { RankRow } from '../components/Ranks';

/** Accounts made before 2027 wear the early member badge. */
const EARLY_UNTIL = Date.UTC(2027, 0, 1);

export function ProfileExtras({ user }: { user: UserProfile }) {
  const t = useT();
  const { level, progress, toNext } = levelOf(user.xp);
  const streak = user.streak >= 2 && user.streakDay >= today() - 1 ? user.streak : 0;
  const early = !!user.createdAt && user.createdAt < EARLY_UNTIL;
  return (
    <>
      <section className="profile-section profile-level" aria-label={t('lv.level', { n: level })}>
        <div className="level-head">
          <span className="level-badge">{t('lv.short', { n: level })}</span>
          <span className="level-next">{t('lv.toNext', { n: toNext, next: level + 1 })}</span>
        </div>
        <div className="level-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label={t('lv.level', { n: level })}>
          <i style={{ '--p': `${Math.round(progress * 100)}%` } as CSSProperties} />
        </div>
        <RankRow user={user} />
        {streak || early ? (
          <div className="profile-badges">
            {streak ? (
              <span className="pf-badge is-streak">
                <Flame size={14} aria-hidden /> {t('lv.streak', { n: streak })}
              </span>
            ) : null}
            {early ? (
              <span className="pf-badge is-early">
                <Sparkles size={14} aria-hidden /> {t('lv.early')}
              </span>
            ) : null}
          </div>
        ) : null}
      </section>
      {user.games.length ? (
        <section className="profile-section">
          <h4>{t('pf.games')}</h4>
          <div className="game-chips">
            {user.games.map((g) => (
              <span key={g} className="game-chip" dir="auto">
                <Gamepad2 size={14} aria-hidden /> {g}
              </span>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}

/** Settings: type a game and press Enter (up to six). */
export function GamesInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const t = useT();
  const [text, setText] = useState('');
  const add = () => {
    const g = text.trim().slice(0, 32);
    if (g && !value.some((x) => x.toLowerCase() === g.toLowerCase()) && value.length < 6) onChange([...value, g]);
    setText('');
  };
  return (
    <div className="field">
      <label className="field-label" htmlFor="games-input">
        {t('pf.games')}
      </label>
      <div className="games-input">
        {value.map((g) => (
          <span key={g} className="game-chip" dir="auto">
            {g}
            <button type="button" aria-label={t('pf.removeGame', { name: g })} onClick={() => onChange(value.filter((x) => x !== g))}>
              <X size={12} />
            </button>
          </span>
        ))}
        {value.length < 6 ? (
          <input
            id="games-input"
            value={text}
            maxLength={32}
            placeholder={value.length ? '' : t('pf.gamesPlaceholder')}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',') {
                e.preventDefault();
                add();
              } else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1));
            }}
            onBlur={add}
            dir="auto"
          />
        ) : null}
      </div>
      <p className="field-hint">{t('pf.gamesHint')}</p>
    </div>
  );
}
