import { Compass, Menu as MenuIcon, Search, Users } from 'lucide-react';
import { useState } from 'react';
import { ServerIcon } from '../components/Avatar';
import { Button, Spinner, toastError } from '../components/ui';
import { joinServer } from '../data/api';
import { useDiscover, useMyServerIds } from '../data/hooks';
import { useT } from '../lib/i18n';
import { navigate } from '../lib/router';
import { mobile$ } from './state';

export function Discover() {
  const t = useT();
  const servers = useDiscover();
  const mine = new Set(useMyServerIds() ?? []);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const list = (servers ?? [])
    .filter((s) => !q || s.name.toLowerCase().includes(q.toLowerCase()) || s.description.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.memberCount - a.memberCount);
  return (
    <div className="discover">
      <header className="chat-header">
        <button type="button" className="icon-btn mobile-only" aria-label={t('nav.openMenu')} onClick={() => mobile$.set('nav')}>
          <MenuIcon size={22} />
        </button>
        <div className="chat-heading">
          <Compass size={22} className="chat-title-icon" aria-hidden />
          <h1 className="chat-title">{t('nav.discover')}</h1>
        </div>
      </header>
      <div className="discover-body">
        <section className="discover-hero">
          <h2>{t('disc.title')}</h2>
          <p>{t('disc.sub')}</p>
          <label className="discover-search">
            <Search size={18} aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('disc.search')} aria-label={t('disc.search')} />
          </label>
        </section>
        {servers === undefined ? (
          <Spinner />
        ) : list.length === 0 ? (
          <p className="discover-empty">{t('disc.empty')}</p>
        ) : (
          <ul className="discover-grid">
            {list.map((s) => {
              const joined = mine.has(s.id);
              return (
                <li key={s.id} className="discover-card">
                  <div className="discover-card-top">
                    <ServerIcon name={s.name} icon={s.icon} id={s.id} size={56} />
                    <div>
                      <h3 dir="auto">{s.name}</h3>
                      <p className="discover-members">
                        <Users size={14} aria-hidden /> {t('sv.memberCount', { n: s.memberCount })}
                      </p>
                    </div>
                  </div>
                  <p className="discover-desc" dir="auto">
                    {s.description || '—'}
                  </p>
                  <Button
                    variant={joined ? 'secondary' : 'primary'}
                    size="sm"
                    loading={busy === s.id}
                    onClick={async () => {
                      if (joined) return navigate(`/channels/${s.id}`);
                      setBusy(s.id);
                      try {
                        await joinServer(s.id, 'public');
                        navigate(`/channels/${s.id}/home`);
                      } catch (e) {
                        toastError(e);
                      } finally {
                        setBusy(null);
                      }
                    }}
                  >
                    {joined ? t('disc.joined') : t('disc.join')}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
