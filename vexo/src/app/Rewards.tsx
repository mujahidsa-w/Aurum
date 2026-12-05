import { Earnings } from '../components/Earnings';
import { BuyCoins } from '../components/BuyCoins';
import { CalendarCheck, Check, Coins, Heart, Mail, Menu as MenuIcon, MessageSquare, ShoppingBag, SmilePlus, Target, UserPlus, Users, UserRound } from 'lucide-react';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Avatar } from '../components/Avatar';
import { isLegend, LEGEND_CREDITS } from '../components/Legend';
import { Aura, BadgeIcon, BannerArt, itemName } from '../components/Cosmetics';
import { Button, confirmDialog, Spinner, toast, toastError } from '../components/ui';
import {
  buyItem,
  checkIn,
  checkinReward,
  claimDaily,
  claimOnce,
  DAILY_REWARD,
  equip,
  ITEMS,
  MSG_GOAL,
  NO_COSMETICS,
  ONCE_REWARD,
  progress,
  REACT_GOAL,
  today,
  useWallet,
  type ItemType,
  type OnceQuest,
  type ShopItem,
} from '../data/economy';
import { useMyServerIds, useRelationships } from '../data/hooks';
import { useMe, useSession } from '../data/session';
import { useT, type Key } from '../lib/i18n';
import { mobile$ } from './state';
import { haptic } from '../lib/haptics';

export function CoinChip({ n }: { n: number | undefined }) {
  return (
    <span className="coin-chip" aria-label={`${n ?? 0}`}>
      <Coins size={16} aria-hidden />
      <span>{n === undefined ? '…' : n.toLocaleString()}</span>
    </span>
  );
}

function Page({ icon, title, coins, children }: { icon: ReactNode; title: string; coins?: number; children: ReactNode }) {
  const t = useT();
  return (
    <div className="friends">
      <header className="chat-header">
        <button type="button" className="icon-btn mobile-only" aria-label={t('nav.openMenu')} onClick={() => mobile$.set('nav')}>
          <MenuIcon size={22} />
        </button>
        <div className="chat-heading">
          {icon}
          <h1 className="chat-title">{title}</h1>
        </div>
        <div className="chat-tools">
          <CoinChip n={coins} />
        </div>
      </header>
      <div className="rewards-body">{children}</div>
    </div>
  );
}

function untilReset() {
  const next = (today() + 1) * 86400000;
  const mins = Math.max(0, Math.round((next - Date.now()) / 60000));
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

function QuestRow({
  icon,
  title,
  sub,
  value,
  goal,
  action,
}: {
  icon: ReactNode;
  title: string;
  sub?: string;
  value?: number;
  goal?: number;
  action: ReactNode;
}) {
  const pct = goal ? Math.min(100, Math.round(((value ?? 0) / goal) * 100)) : undefined;
  return (
    <li className="quest">
      <span className="quest-icon">{icon}</span>
      <div className="quest-text">
        <strong>{title}</strong>
        {sub ? <span className="quest-sub">{sub}</span> : null}
        {pct !== undefined ? (
          <span className="quest-bar" role="progressbar" aria-valuenow={value} aria-valuemax={goal} aria-valuemin={0}>
            <i style={{ width: `${pct}%` }} />
            <em>
              {Math.min(value ?? 0, goal!)}/{goal}
            </em>
          </span>
        ) : null}
      </div>
      <div className="quest-action">{action}</div>
    </li>
  );
}

function ClaimButton({ reward, ready, claimed, onClaim }: { reward: number; ready: boolean; claimed: boolean; onClaim: () => Promise<unknown> }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  if (claimed)
    return (
      <span className="quest-done">
        <Check size={16} aria-hidden /> {t('eco.claimed')}
      </span>
    );
  return (
    <Button
      size="sm"
      variant={ready ? 'primary' : 'secondary'}
      disabled={!ready}
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await onClaim();
          haptic('success');
          toast(t('eco.got', { n: reward }), 'success');
        } catch (e) {
          if (String((e as { code?: string }).code).includes('permission')) toast(t('eco.notYet'), 'info');
          else toastError(e);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Coins size={14} aria-hidden /> {t('eco.claim', { n: reward })}
    </Button>
  );
}

export function QuestsPage() {
  const t = useT();
  const w = useWallet();
  const me = useMe();
  const { user } = useSession();
  const rels = useRelationships() ?? [];
  const servers = useMyServerIds() ?? [];
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 60000);
    return () => clearInterval(id);
  }, []);
  if (w === undefined || w === null) {
    return (
      <Page icon={<Target size={22} className="chat-title-icon" aria-hidden />} title={t('eco.quests')}>
        {w === null ? <p className="form-error">{t('err.rules')}</p> : <Spinner />}
      </Page>
    );
  }
  const p = progress(w);
  const streakNext = w && w.daily === today() - 1 ? w.streak + 1 : 1;
  const friend = rels.find((r) => r.type === 'friend')?.id;
  const once: { id: OnceQuest; icon: ReactNode; title: Key; ready: boolean; proof?: string }[] = [
    { id: 'once_profile', icon: <UserRound size={20} />, title: 'eco.qProfile', ready: !!me?.avatar && !!me?.about },
    { id: 'once_friend', icon: <UserPlus size={20} />, title: 'eco.qFriend', ready: !!friend, proof: friend },
    { id: 'once_server', icon: <Users size={20} />, title: 'eco.qServer', ready: servers.length > 0, proof: servers[0] },
    { id: 'once_verify', icon: <Mail size={20} />, title: 'eco.qVerify', ready: !!user?.emailVerified },
  ];
  return (
    <Page icon={<Target size={22} className="chat-title-icon" aria-hidden />} title={t('eco.quests')} coins={w?.coins}>
      <p className="rewards-lead">{t('eco.questsSub')}</p>
      <section className="rewards-section">
        <div className="rewards-head">
          <h2>{t('eco.daily')}</h2>
          <span className="muted">{t('eco.resets', { time: untilReset() })}</span>
        </div>
        <ul className="quest-list">
          <QuestRow
            icon={<CalendarCheck size={20} />}
            title={t('eco.checkin')}
            sub={t('eco.checkinSub', { n: p.checkedIn ? w?.streak ?? 1 : streakNext })}
            action={<ClaimButton reward={checkinReward(streakNext)} ready={!!w && !p.checkedIn} claimed={p.checkedIn} onClaim={checkIn} />}
          />
          <QuestRow
            icon={<MessageSquare size={20} />}
            title={t('eco.msgs', { n: MSG_GOAL })}
            value={p.msgs}
            goal={MSG_GOAL}
            action={<ClaimButton reward={DAILY_REWARD.daily_msgs} ready={p.msgs >= MSG_GOAL} claimed={p.claimedMsgs} onClaim={() => claimDaily('daily_msgs')} />}
          />
          <QuestRow
            icon={<SmilePlus size={20} />}
            title={t('eco.react', { n: REACT_GOAL })}
            value={p.reacted}
            goal={REACT_GOAL}
            action={<ClaimButton reward={DAILY_REWARD.daily_react} ready={p.reacted >= REACT_GOAL} claimed={p.claimedReact} onClaim={() => claimDaily('daily_react')} />}
          />
        </ul>
      </section>
      <section className="rewards-section">
        <div className="rewards-head">
          <h2>{t('eco.once')}</h2>
        </div>
        <ul className="quest-list">
          {once.map((q) => (
            <QuestRow
              key={q.id}
              icon={q.icon}
              title={t(q.title)}
              action={<ClaimButton reward={ONCE_REWARD[q.id]} ready={q.ready} claimed={!!w?.done.includes(q.id)} onClaim={() => claimOnce(q.id, q.proof)} />}
            />
          ))}
        </ul>
      </section>
    </Page>
  );
}

const SECTIONS: { type: ItemType; title: Key; sub?: Key; legendary?: boolean }[] = [
  { type: 'effect', title: 'eco.legendary', sub: 'eco.legendarySub', legendary: true },
  { type: 'effect', title: 'eco.effects' },
  { type: 'aura', title: 'eco.auras' },
  { type: 'frame', title: 'eco.frames' },
  { type: 'theme', title: 'eco.themes' },
  { type: 'name', title: 'eco.names' },
  { type: 'badge', title: 'eco.badges' },
];

function ItemPreview({ item }: { item: ShopItem }) {
  const me = useMe();
  if (!me) return null;
  if (item.type === 'effect' && item.rarity === 'legendary' && item.fx) {
    const preview = { ...me, cosmetics: { ...me.cosmetics, effect: item.id } };
    return (
      <div className="item-preview is-legend">
        <BannerArt user={preview} />
        <Avatar user={preview} size={64} />
      </div>
    );
  }
  if (item.type === 'effect') {
    const preview = { ...me, cosmetics: { ...me.cosmetics, effect: item.id } };
    return (
      <div className="item-preview is-fx">
        <Avatar user={preview} size={64} />
      </div>
    );
  }
  if (item.type === 'aura') {
    const preview = { ...me, cosmetics: { ...me.cosmetics, aura: item.id } };
    return (
      <div className="item-preview is-aura" style={{ '--pa': item.colors![0], '--pb': item.colors![1] } as CSSProperties}>
        <Aura user={preview} />
        <Avatar user={me} size={40} noFrame />
        <span className="item-theme-name">{me.displayName}</span>
      </div>
    );
  }
  if (item.type === 'frame') {
    const preview = { ...me, cosmetics: { ...me.cosmetics, frame: item.id } };
    return (
      <div className="item-preview">
        <Avatar user={preview} size={64} />
      </div>
    );
  }
  if (item.type === 'theme')
    return (
      <div className="item-preview is-theme" style={{ '--pa': item.colors![0], '--pb': item.colors![1] } as CSSProperties}>
        <Avatar user={me} size={40} noFrame />
        <span className="item-theme-name">{me.displayName}</span>
      </div>
    );
  if (item.type === 'name')
    return (
      <div className="item-preview">
        <span className={['item-name-sample', item.fx ? `name-fx name-fx-${item.fx}` : ''].filter(Boolean).join(' ')} style={{ color: item.color }}>
          {me.displayName}
        </span>
      </div>
    );
  return (
    <div className="item-preview">
      <span className="item-badge-sample">
        {me.displayName}
        <BadgeIcon id={item.id} size={18} />
      </span>
    </div>
  );
}

function ItemCard({ item }: { item: ShopItem }) {
  const t = useT();
  const w = useWallet();
  const me = useMe();
  const [busy, setBusy] = useState(false);
  const owned = !!w?.owned.includes(item.id);
  const inUse = me?.cosmetics?.[item.type] === item.id;
  const short = (w?.coins ?? 0) < item.price;
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      if ((e as Error).message === 'not-enough') toast(t('eco.notEnough'), 'info');
      else toastError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className={['shop-item', inUse && 'is-on'].filter(Boolean).join(' ')}>
      <ItemPreview item={item} />
      <div className="shop-item-foot">
        <strong className="shop-item-name">{itemName(item.id)}</strong>
        {item.rarity === 'legendary' && isLegend(item.fx) && LEGEND_CREDITS[item.fx].by ? (
          <a className="item-credit" href={LEGEND_CREDITS[item.fx].url} target="_blank" rel="noreferrer">
            {t('eco.footage', { by: LEGEND_CREDITS[item.fx].by, license: LEGEND_CREDITS[item.fx].license })}
          </a>
        ) : null}
        {owned ? (
          inUse ? (
            <Button size="sm" variant="secondary" loading={busy} onClick={() => run(() => equip(me!.cosmetics ?? NO_COSMETICS, item.type, ''))}>
              {t('eco.unequip')}
            </Button>
          ) : (
            <Button size="sm" loading={busy} onClick={() => run(() => equip(me!.cosmetics ?? NO_COSMETICS, item.type, item.id))}>
              {t('eco.equip')}
            </Button>
          )
        ) : (
          <Button
            size="sm"
            variant={short ? 'secondary' : 'primary'}
            disabled={!w || short}
            loading={busy}
            onClick={async () => {
              if (!(await confirmDialog({ title: t('eco.shop'), body: t('eco.buyConfirm', { item: itemName(item.id), n: item.price }), confirmLabel: t('eco.buy', { n: item.price }) }))) return;
              await run(async () => {
                await buyItem(item.id);
                await equip(me!.cosmetics ?? NO_COSMETICS, item.type, item.id);
                haptic('success');
                toast(t('eco.bought', { item: itemName(item.id) }), 'success');
              });
            }}
          >
            <Coins size={14} aria-hidden />
            {short && w ? t('eco.need', { n: item.price - w.coins }) : t('eco.buy', { n: item.price })}
          </Button>
        )}
      </div>
      {inUse ? <span className="shop-item-tag">{t('eco.equipped')}</span> : null}
    </li>
  );
}

export function ShopPage() {
  const t = useT();
  const w = useWallet();
  return (
    <Page icon={<ShoppingBag size={22} className="chat-title-icon" aria-hidden />} title={t('eco.shop')} coins={w?.coins}>
      <p className="rewards-lead">{t('eco.shopSub')}</p>
      {w === null ? <p className="form-error">{t('err.rules')}</p> : null}
      <BuyCoins />
      <Earnings />
      {SECTIONS.map((sec) => (
        <section key={sec.title} className={sec.legendary ? 'rewards-section is-legendary' : 'rewards-section'}>
          <div className="rewards-head">
            <h2>{t(sec.title)}</h2>
            {sec.sub ? <p>{t(sec.sub)}</p> : null}
          </div>
          <ul className={sec.legendary ? 'shop-grid is-legendary' : 'shop-grid'}>
            {ITEMS.filter((i) => i.type === sec.type && !!i.rarity === !!sec.legendary).map((i) => (
              <ItemCard key={i.id} item={i} />
            ))}
          </ul>
        </section>
      ))}
      <p className="rewards-foot">
        <Heart size={14} aria-hidden /> {t('brand.by')}
      </p>
    </Page>
  );
}
