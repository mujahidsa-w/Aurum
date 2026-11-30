import { Clock, Gamepad2, Heart, Leaf, Lightbulb, Pizza, Plane, Search, Smile, Sparkles, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Gif, ServerEmoji } from '../data/types';
import { CATEGORIES, EMOJI, getRecent, pushRecent, searchEmoji, ALL_EMOJI, type Emoji } from '../lib/emoji';
import { useT } from '../lib/i18n';
import { prefs } from '../lib/prefs';
import { STICKERS, stickerUrl } from './RichMessage';

const TENOR_KEY = String(import.meta.env.VITE_TENOR_KEY ?? '');
interface TenorResult {
  id: string;
  media_formats: Record<string, { url: string; dims: [number, number] }>;
}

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

interface PickerProps {
  onPick: (e: string) => void;
  /** The server's own emoji, shown first. */
  custom?: ServerEmoji[];
  customLabel?: string;
  /** In the message box: stickers and GIFs too. */
  onSticker?: (code: string) => void;
  onGif?: (gif: Gif) => void;
  onUploadGif?: () => void;
}

export function EmojiPicker(props: PickerProps) {
  const t = useT();
  const [tab, setTab] = useState<'emoji' | 'sticker' | 'gif'>('emoji');
  const tabs = props.onSticker || props.onGif;
  return (
    <div className="emoji-picker" onKeyDown={(e) => e.stopPropagation()}>
      {tabs ? (
        <div className="picker-tabs" role="tablist">
          {(['emoji', 'gif', 'sticker'] as const).map((id) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'picker-tab is-on' : 'picker-tab'} onClick={() => setTab(id)}>
              {t(id === 'emoji' ? 'pick.emoji' : id === 'gif' ? 'pick.gifs' : 'pick.stickers')}
            </button>
          ))}
        </div>
      ) : null}
      {tab === 'emoji' ? <EmojiTab {...props} /> : tab === 'sticker' ? <StickerTab onPick={props.onSticker!} /> : <GifTab onPick={props.onGif!} onUpload={props.onUploadGif} />}
    </div>
  );
}

function StickerTab({ onPick }: { onPick: (code: string) => void }) {
  const t = useT();
  return (
    <div className="emoji-scroll sticker-scroll">
      <h3 className="emoji-head">{t('pick.stickers')}</h3>
      <div className="sticker-grid">
        {STICKERS.map((s) => (
          <button key={s.code} type="button" className="sticker-cell" onClick={() => onPick(s.code)} aria-label={s.e}>
            <img src={stickerUrl(s.code)} alt="" loading="lazy" onError={(e) => ((e.currentTarget as HTMLImageElement).replaceWith(document.createTextNode(s.e)))} />
          </button>
        ))}
      </div>
    </div>
  );
}

function GifTab({ onPick, onUpload }: { onPick: (g: Gif) => void; onUpload?: () => void }) {
  const t = useT();
  const [q, setQ] = useState('');
  const [items, setItems] = useState<TenorResult[] | null>(null);
  useEffect(() => {
    if (!TENOR_KEY) return;
    const ctrl = new AbortController();
    const id = setTimeout(async () => {
      const locale = prefs.get().locale === 'ar' ? 'ar_SA' : 'en_US';
      const base = q.trim() ? `search?q=${encodeURIComponent(q.trim())}&` : 'featured?';
      try {
        const res = await fetch(`https://tenor.googleapis.com/v2/${base}key=${TENOR_KEY}&client_key=vexo&limit=30&media_filter=gif,tinygif&contentfilter=medium&locale=${locale}`, { signal: ctrl.signal });
        const body = (await res.json()) as { results?: TenorResult[] };
        setItems(body.results ?? []);
      } catch {
        if (!ctrl.signal.aborted) setItems([]);
      }
    }, q ? 300 : 0);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [q]);
  return (
    <>
      {TENOR_KEY ? (
        <div className="emoji-search">
          <Search size={16} aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('pick.gifSearch')} aria-label={t('pick.gifSearch')} autoFocus />
        </div>
      ) : null}
      <div className="emoji-scroll gif-scroll">
        {!TENOR_KEY ? (
          <div className="gif-empty">
            <Sparkles size={26} aria-hidden />
            <p>{t('pick.gifNoKey')}</p>
          </div>
        ) : items === null ? null : items.length ? (
          <div className="gif-grid">
            {items.map((r) => {
              const small = r.media_formats.tinygif ?? r.media_formats.gif;
              const big = r.media_formats.gif ?? small;
              if (!small) return null;
              return (
                <button key={r.id} type="button" className="gif-cell" onClick={() => onPick({ url: big.url, w: big.dims[0], h: big.dims[1] })}>
                  <img src={small.url} alt="" loading="lazy" referrerPolicy="no-referrer" />
                </button>
              );
            })}
          </div>
        ) : (
          <p className="emoji-none">{t('emo.none')}</p>
        )}
        {onUpload ? (
          <button type="button" className="gif-upload" onClick={onUpload}>
            <Upload size={16} /> {t('pick.gifUpload')}
          </button>
        ) : null}
        {TENOR_KEY ? <p className="gif-credit">Tenor</p> : null}
      </div>
    </>
  );
}

function EmojiTab({ onPick, custom, customLabel }: PickerProps) {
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
    if (!e.startsWith('<:')) pushRecent(e);
    onPick(e);
  };
  const customList = custom ?? [];
  const customHits = q ? customList.filter((c) => c.name.toLowerCase().includes(q.toLowerCase().replace(/:/g, ''))) : customList;
  const sections = [...(recent.length ? [{ id: 'recent', label: t('emo.recent'), list: recent }] : []), ...CATEGORIES.map((c) => ({ id: c.id, label: t(c.label), list: EMOJI[c.id] }))];
  const customGrid = customHits.length ? (
    <section data-cat="custom">
      <h3 className="emoji-head">{customLabel || t('emo.server')}</h3>
      <div className="emoji-grid">
        {customHits.map((c) => (
          <button key={c.id} type="button" className="emoji-cell" onClick={() => pick(`<:${c.name}:${c.id}>`)} onMouseEnter={() => setHover({ e: '', n: c.name, k: c.data })} aria-label={`:${c.name}:`}>
            <img className="custom-emoji" src={c.data} alt="" width={28} height={28} />
          </button>
        ))}
      </div>
    </section>
  ) : null;
  return (
    <>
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
          {customGrid}
          {results ? (
            results.length || customHits.length ? (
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
            <span className="emoji-foot-glyph">{hover.e || <img className="custom-emoji" src={hover.k} alt="" width={26} height={26} />}</span>
            <span className="emoji-foot-name">:{hover.n}:</span>
          </>
        ) : null}
      </div>
    </>
  );
}
