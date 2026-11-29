import { Clock, Gamepad2, Heart, Leaf, Lightbulb, Pizza, Plane, Search, Smile } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORIES, EMOJI, getRecent, pushRecent, searchEmoji, ALL_EMOJI, type Emoji } from '../lib/emoji';
import { useT } from '../lib/i18n';

const ICONS: Record<string, typeof Smile> = {
  recent: Clock,
  people: Smile,
  nature: Leaf,
  food: Pizza,
  activity: Gamepad2,
  travel: Plane,
  objects: Lightbulb,
  symbols: Heart,
};

export function EmojiPicker({ onPick }: { onPick: (e: string) => void }) {
  const t = useT();
  const [q, setQ] = useState('');
  const [hover, setHover] = useState<Emoji | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const recent = useMemo(() => getRecent().map((e) => ALL_EMOJI.find((x) => x.e === e)).filter(Boolean) as Emoji[], []);
  useEffect(() => {
    requestAnimationFrame(() => input.current?.focus());
  }, []);
  const results = q ? searchEmoji(q, 120) : null;
  const pick = (e: string) => {
    pushRecent(e);
    onPick(e);
  };
  const sections = [...(recent.length ? [{ id: 'recent', label: t('emo.recent'), list: recent }] : []), ...CATEGORIES.map((c) => ({ id: c.id, label: t(c.label), list: EMOJI[c.id] }))];
  return (
    <div className="emoji-picker" onKeyDown={(e) => e.stopPropagation()}>
      <div className="emoji-search">
        <Search size={16} aria-hidden />
        <input
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('emo.search')}
          aria-label={t('emo.search')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && results?.[0]) {
              e.preventDefault();
              pick(results[0].e);
            }
          }}
        />
      </div>
      <div className="emoji-main">
        {!q ? (
          <nav className="emoji-cats" aria-label={t('msg.emoji')}>
            {sections.map((s) => {
              const Icon = ICONS[s.id] ?? Smile;
              return (
                <button
                  key={s.id}
                  type="button"
                  className="emoji-cat"
                  aria-label={s.label}
                  title={s.label}
                  onClick={() => scroller.current?.querySelector(`[data-cat="${s.id}"]`)?.scrollIntoView({ block: 'start' })}
                >
                  <Icon size={18} />
                </button>
              );
            })}
          </nav>
        ) : null}
        <div className="emoji-scroll" ref={scroller}>
          {results ? (
            results.length ? (
              <div className="emoji-grid">
                {results.map((em) => (
                  <button key={em.e} type="button" className="emoji-cell" onClick={() => pick(em.e)} onMouseEnter={() => setHover(em)} aria-label={em.n}>
                    {em.e}
                  </button>
                ))}
              </div>
            ) : (
              <p className="emoji-none">{t('emo.none')}</p>
            )
          ) : (
            sections.map((s) => (
              <section key={s.id} data-cat={s.id}>
                <h3 className="emoji-head">{s.label}</h3>
                <div className="emoji-grid">
                  {s.list.map((em) => (
                    <button key={s.id + em.e} type="button" className="emoji-cell" onClick={() => pick(em.e)} onMouseEnter={() => setHover(em)} aria-label={em.n}>
                      {em.e}
                    </button>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      </div>
      <div className="emoji-foot" aria-live="polite">
        {hover ? (
          <>
            <span className="emoji-foot-glyph">{hover.e}</span>
            <span className="emoji-foot-name">:{hover.n}:</span>
          </>
        ) : null}
      </div>
    </div>
  );
}
