import { ChevronLeft, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { ServerIcon } from '../components/Avatar';
import { Button, Spinner, toastError } from '../components/ui';
import { joinServer } from '../data/api';
import { useDiscover, useMyServerIds } from '../data/hooks';
import { useT, type Key } from '../lib/i18n';
import { navigate } from '../lib/router';
import { openOverlay } from './state';

// Categories by keywords in a community's name and description (English and Arabic).
const CATS: { id: string; words: RegExp }[] = [
  { id: 'gaming', words: /game|gaming|play|esport|pubg|fifa|minecraft|لعب|ألعاب|العاب|قيم/i },
  { id: 'travel', words: /travel|trip|tour|سفر|رحل|سياح/i },
  { id: 'anime', words: /anime|manga|otaku|انمي|أنمي|مانغا/i },
  { id: 'tech', words: /tech|code|dev|program|ai\b|برمج|تقني|كود/i },
  { id: 'music', words: /music|song|rap|موسيق|غنا|اغاني|أغاني/i },
  { id: 'sports', words: /sport|football|soccer|gym|fitness|رياض|كرة|جيم/i },
];

export function Discover() {
  const t = useT();
  const servers = useDiscover();
  const mine = new Set(useMyServerIds() ?? []);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [busy, setBusy] = useState<string | null>(null);
  const list = (servers ?? [])
    .filter((s) => !q || s.name.toLowerCase().includes(q.toLowerCase()) || s.description.toLowerCase().includes(q.toLowerCase()))
    .filter((s) => cat === 'all' || CATS.find((c) => c.id === cat)!.words.test(`${s.name} ${s.description}`))
    .sort((a, b) => b.memberCount - a.memberCount);
  const join = async (id: string) => {
    if (mine.has(id)) return navigate(`/channels/${id}/home`);
    setBusy(id);
    try {
      await joinServer(id, 'public');
      navigate(`/channels/${id}/home`);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="phone-page comm-page">
      <div className="comm-head">
        <button type="button" className="icon-btn mobile-only" aria-label={t('c.back')} onClick={() => history.back()}>
          <ChevronLeft size={22} className="flip-rtl" />
        </button>
        <h1>{t('comm.title')}</h1>
        <button type="button" className="comm-plus" aria-label={t('nav.addServer')} onClick={() => openOverlay({ kind: 'createServer' })}>
          <Plus size={20} strokeWidth={2.6} />
        </button>
      </div>
      <label className="ex-search">
        <Search size={18} aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('disc.search')} aria-label={t('disc.search')} dir="auto" />
      </label>
      <div className="comm-cats" role="tablist">
        {['all', ...CATS.map((c) => c.id)].map((c) => (
          <button key={c} type="button" role="tab" aria-selected={cat === c} className={cat === c ? 'is-on' : ''} onClick={() => setCat(c)}>
            {t(`comm.c.${c}` as Key)}
          </button>
        ))}
      </div>
      {servers === undefined ? (
        <Spinner />
      ) : list.length === 0 ? (
        <p className="vp-empty">{t('disc.empty')}</p>
      ) : (
        <ul className="comm-list">
          {list.map((s) => {
            const joined = mine.has(s.id);
            return (
              <li key={s.id}>
                <button type="button" className="comm-row" onClick={() => void join(s.id)}>
                  <ServerIcon name={s.name} icon={s.icon} id={s.id} size={56} />
                  <span className="comm-text">
                    <strong dir="auto">{s.name}</strong>
                    <span>{t('sv.memberCount', { n: s.memberCount.toLocaleString() })}</span>
                    {s.description ? <span className="comm-desc" dir="auto">{s.description}</span> : null}
                  </span>
                </button>
                <Button size="sm" variant={joined ? 'secondary' : 'primary'} loading={busy === s.id} className="comm-join" onClick={() => void join(s.id)}>
                  {joined ? t('disc.joined') : t('disc.join')}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
