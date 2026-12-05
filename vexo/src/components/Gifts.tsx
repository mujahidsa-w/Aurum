// Gifts on screen: the picker, the card in the conversation, and the full-screen moment.
import { Coins, Gift as GiftIcon } from 'lucide-react';
import { useEffect, useState, type CSSProperties } from 'react';
import { useWallet } from '../data/economy';
import { giftById, giftShare, GIFTS, giftShow$, playGift, sendGift, type GiftDef } from '../data/gifts';
import { useUser } from '../data/hooks';
import { myUid } from '../data/session';
import type { ChatTarget, Message } from '../data/types';
import { prefs } from '../lib/prefs';
import { sfx } from '../lib/sfx';
import { createStore } from '../lib/store';
import { useT } from '../lib/i18n';
import { confirmDialog, Modal, Portal, toast, toastError } from './ui';

const giftName = (g: GiftDef) => (prefs.get().locale === 'ar' ? g.ar : g.en);
const fmt = (n: number) => n.toLocaleString(prefs.get().locale === 'ar' ? 'ar' : 'en-US');

// ---------- picker ----------
const picker$ = createStore<{ target: ChatTarget; to: string } | null>(null);
export const openGiftPicker = (target: ChatTarget, to: string) => picker$.set({ target, to });

export function GiftPickerHost() {
  const p = picker$.use();
  const t = useT();
  const w = useWallet();
  const to = useUser(p?.to ?? null);
  const [busy, setBusy] = useState<string | null>(null);
  if (!p) return null;
  const close = () => picker$.set(null);
  const pick = async (g: GiftDef) => {
    if (!w || w.coins < g.price) {
      toast(t('gift.notEnough'), 'info');
      return;
    }
    if (g.price >= 999 && !(await confirmDialog({ title: t('gift.title'), body: t('gift.confirm', { gift: giftName(g), name: to?.displayName ?? '', n: fmt(g.price) }), confirmLabel: t('gift.send') }))) return;
    setBusy(g.id);
    try {
      await sendGift(p.target, p.to, g.id);
      close();
    } catch (e) {
      if ((e as Error).message === 'not-enough') toast(t('gift.notEnough'), 'info');
      else toastError(e);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Modal open onClose={close} title={t('gift.title')} sub={t('gift.sub', { name: to?.displayName ?? '' })} size="md" className="gift-modal">
      <div className="gift-balance">
        <Coins size={16} aria-hidden /> {t('gift.balance', { n: fmt(w?.coins ?? 0) })}
      </div>
      <ul className="gift-grid">
        {GIFTS.map((g) => {
          const short = !w || w.coins < g.price;
          return (
            <li key={g.id}>
              <button type="button" className={['gift-tile', g.fx && 'is-big', short && 'is-short'].filter(Boolean).join(' ')} disabled={!!busy} onClick={() => pick(g)} aria-label={`${giftName(g)} · ${fmt(g.price)}`}>
                {g.fx ? <img className="gift-tile-art" src={`${import.meta.env.BASE_URL}fx/${g.fx}.jpg`} alt="" loading="lazy" /> : null}
                <span className="gift-tile-emoji" aria-hidden>
                  {g.emoji}
                </span>
                <span className="gift-tile-name">{giftName(g)}</span>
                <span className="gift-tile-price">
                  <Coins size={12} aria-hidden /> {fmt(g.price)}
                </span>
                {busy === g.id ? <span className="gift-tile-busy" /> : null}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="gift-note">{t('gift.note')}</p>
    </Modal>
  );
}

/** The gift button in a one-to-one conversation. */
export function GiftButton({ target, to, className }: { target: ChatTarget; to: string; className?: string }) {
  const t = useT();
  return (
    <button type="button" className={className ?? 'composer-btn composer-gift'} aria-label={t('gift.title')} title={t('gift.title')} onClick={() => openGiftPicker(target, to)}>
      <GiftIcon size={22} />
    </button>
  );
}

// ---------- in the conversation ----------
export function GiftCard({ msg }: { msg: Message }) {
  const t = useT();
  const g = msg.gift ? giftById(msg.gift.id) : null;
  const from = useUser(msg.authorId);
  const to = useUser(msg.gift?.to ?? null);
  const me = myUid();
  // A gift that just arrived plays for whoever has the conversation open.
  useEffect(() => {
    if (msg.gift && Date.now() - msg.createdAt < 20000) playGift(msg.gift.gid, msg.gift.id, msg.authorId, msg.gift.to);
  }, [msg.gift, msg.createdAt, msg.authorId]);
  if (!g || !msg.gift) return null;
  return (
    <button
      type="button"
      className={['gift-card', g.fx && 'is-big'].filter(Boolean).join(' ')}
      onClick={() => giftShow$.set({ key: Date.now(), item: g.id, from: msg.authorId, to: msg.gift!.to })}
      aria-label={t('gift.replay')}
    >
      {g.fx ? <img className="gift-card-art" src={`${import.meta.env.BASE_URL}fx/${g.fx}.jpg`} alt="" /> : null}
      <span className="gift-card-emoji" aria-hidden>
        {g.emoji}
      </span>
      <span className="gift-card-text">
        <strong>{giftName(g)}</strong>
        <span>{t('gift.line', { from: from?.displayName ?? '…', to: to?.displayName ?? '…' })}</span>
        {msg.gift.to === me ? <span className="gift-card-plus">+{fmt(giftShare(g.price))}</span> : <span className="gift-card-price">{fmt(g.price)}</span>}
      </span>
    </button>
  );
}

// ---------- the big moment ----------
export function GiftShowHost() {
  const s = giftShow$.use();
  const g = s ? giftById(s.item) : null;
  const from = useUser(s?.from ?? null);
  const to = useUser(s?.to ?? null);
  const t = useT();
  useEffect(() => {
    if (!s || !g) return;
    sfx(g.fx ? 'giftBig' : 'gift');
    const timer = setTimeout(() => giftShow$.set(null), g.fx ? 5200 : 3200);
    return () => clearTimeout(timer);
  }, [s?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!s || !g) return null;
  return (
    <Portal>
      <div className={['gift-show', g.fx && 'is-big'].filter(Boolean).join(' ')} key={s.key} role="status" aria-live="polite" onClick={() => giftShow$.set(null)}>
        {g.fx ? <video className="gift-show-video" src={`${import.meta.env.BASE_URL}fx/${g.fx}.mp4`} autoPlay muted playsInline loop /> : null}
        <div className="gift-show-shade" />
        <div className="gift-show-burst" aria-hidden>
          {Array.from({ length: 16 }, (_, i) => (
            <span key={i} style={{ '--i': i, '--r': `${(i * 137) % 360}deg` } as CSSProperties}>
              {g.emoji}
            </span>
          ))}
        </div>
        <div className="gift-show-main">
          <div className="gift-show-emoji">{g.emoji}</div>
          <div className="gift-show-name">{giftName(g)}</div>
          <div className="gift-show-who">{t('gift.line', { from: from?.displayName ?? '…', to: to?.displayName ?? '…' })}</div>
        </div>
      </div>
    </Portal>
  );
}

/** Show and toast for a gift your app just claimed. */
export function announceReceived(p: { id: string; from: string; item: string; share: number }) {
  const g = giftById(p.item);
  if (!g) return;
  playGift(p.id, p.item, p.from, myUid());
  toast(`${g.emoji} ${giftName(g)} · +${fmt(p.share)}`, 'success');
}
