// Coins for money: the packs on sale come from the push sender (COIN_PACKS); paying happens on
// the shop's page (Gumroad), and the push sender adds the coins when the shop confirms it.
import { Coins } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useWallet } from '../data/economy';
import { myUid } from '../data/session';
import { useT } from '../lib/i18n';
import { prefs } from '../lib/prefs';
import { PUSH_URL } from '../lib/push';
import { toast } from './ui';

interface Pack {
  coins: number;
  price: string;
  url: string;
}

let cache: Pack[] | null = null;
async function loadPacks(): Promise<Pack[]> {
  if (cache) return cache;
  if (!PUSH_URL) return [];
  try {
    const r = await fetch(`${PUSH_URL}/coins`);
    const j = (await r.json()) as { packs?: Pack[] };
    cache = Array.isArray(j.packs) ? j.packs : [];
  } catch {
    cache = [];
  }
  return cache;
}

export function checkoutUrl(pack: Pack, uid: string) {
  const u = new URL(pack.url);
  if (/(^|\.)gumroad\.com$/.test(u.hostname)) {
    // Gumroad hands URL parameters back to us with the sale (url_params[uid]).
    u.searchParams.set('uid', uid);
    u.searchParams.set('wanted', 'true');
  } else u.searchParams.set('checkout[custom][uid]', uid);
  return u.toString();
}

export function BuyCoins() {
  const t = useT();
  const w = useWallet();
  const [packs, setPacks] = useState<Pack[] | null>(null);
  const before = useRef<number | null>(null);
  useEffect(() => {
    void loadPacks().then(setPacks);
  }, []);
  // Coins arriving after a purchase: say so.
  useEffect(() => {
    if (!w) return;
    if (before.current !== null && w.coins > before.current + 2 && (w as { bought?: number }).bought !== undefined) toast(t('buy.arrived', { n: (w.coins - before.current).toLocaleString() }), 'success');
    before.current = w.coins;
  }, [w?.coins]); // eslint-disable-line react-hooks/exhaustive-deps
  const fmt = (n: number) => n.toLocaleString(prefs.get().locale === 'ar' ? 'ar' : 'en-US');
  return (
    <section className="rewards-section buy-coins">
      <div className="rewards-head">
        <h2>{t('buy.title')}</h2>
        <p>{t('buy.sub')}</p>
      </div>
      {packs === null ? null : packs.length === 0 ? (
        <p className="buy-soon">{t('buy.soon')}</p>
      ) : (
        <ul className="buy-grid">
          {packs.map((p, i) => (
            <li key={p.coins}>
              <a className={['buy-pack', i === packs.length - 1 && 'is-best'].filter(Boolean).join(' ')} href={checkoutUrl(p, myUid())} target="_blank" rel="noreferrer">
                <span className="buy-coins-n">
                  <Coins size={18} aria-hidden /> {fmt(p.coins)}
                </span>
                <span className="buy-price">{p.price}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
