import { Check, Menu as MenuIcon, MessageCircle, MoreVertical, Search, Users, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Avatar } from '../components/Avatar';
import { Button, confirmDialog, openMenu, Tip, toastError } from '../components/ui';
import { acceptFriend, blockUser, openDm, removeRelationship, sendFriendRequest, unblockUser, type FriendResult } from '../data/api';
import { useRelationships, useUsers } from '../data/hooks';
import { now$, presenceOf } from '../data/session';
import type { Relationship, UserProfile } from '../data/types';
import { useT, type Key } from '../lib/i18n';
import { navigate } from '../lib/router';
import { showProfilePopover } from './Profile';
import { mobile$ } from './state';

type Tab = 'online' | 'all' | 'pending' | 'blocked' | 'add';

const RESULT: Record<FriendResult, { key: Key; ok: boolean }> = {
  sent: { key: 'fr.sent', ok: true },
  accepted: { key: 'fr.accepted', ok: true },
  notFound: { key: 'fr.notFound', ok: false },
  self: { key: 'fr.self', ok: false },
  already: { key: 'fr.already', ok: false },
  alreadySent: { key: 'fr.alreadySent', ok: false },
  blocked: { key: 'fr.blockedThem', ok: false },
  cannot: { key: 'fr.cannot', ok: false },
};

export function FriendsPage() {
  const t = useT();
  const rels = useRelationships();
  const users = useUsers((rels ?? []).map((r) => r.id));
  const now = now$.use();
  const [tab, setTab] = useState<Tab>(() => (new URLSearchParams(location.search).get('tab') === 'blocked' ? 'blocked' : 'online'));
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const withUser = (rels ?? []).map((r) => ({ r, u: users[`users/${r.id}`] }));
    let out = withUser;
    if (tab === 'online') out = withUser.filter((x) => x.r.type === 'friend' && presenceOf(x.u, now) !== 'offline');
    else if (tab === 'all') out = withUser.filter((x) => x.r.type === 'friend');
    else if (tab === 'pending') out = withUser.filter((x) => x.r.type === 'incoming' || x.r.type === 'outgoing');
    else if (tab === 'blocked') out = withUser.filter((x) => x.r.type === 'blocked');
    const s = q.trim().toLowerCase();
    if (s) out = out.filter((x) => x.u && (x.u.displayName.toLowerCase().includes(s) || x.u.username.includes(s)));
    return out.sort((a, b) => (a.u?.displayName ?? '').localeCompare(b.u?.displayName ?? ''));
  }, [rels, users, tab, q, now]);
  const pending = (rels ?? []).filter((r) => r.type === 'incoming').length;
  const online = (rels ?? []).filter((r) => r.type === 'friend' && presenceOf(users[`users/${r.id}`], now) !== 'offline').map((r) => users[`users/${r.id}`]);

  const tabs: { id: Tab; label: string }[] = [
    { id: 'online', label: t('fr.online') },
    { id: 'all', label: t('fr.all') },
    { id: 'pending', label: t('fr.pending') },
    { id: 'blocked', label: t('fr.blocked') },
  ];
  const countKey: Record<Exclude<Tab, 'add'>, Key> = { online: 'fr.count.online', all: 'fr.count.all', pending: 'fr.count.pending', blocked: 'fr.count.blocked' };
  const emptyKey: Record<Exclude<Tab, 'add'>, Key> = { online: 'fr.empty.online', all: 'fr.empty.all', pending: 'fr.empty.pending', blocked: 'fr.empty.blocked' };

  return (
    <div className="friends">
      <header className="chat-header">
        <button type="button" className="icon-btn mobile-only" aria-label={t('nav.openMenu')} onClick={() => mobile$.set('nav')}>
          <MenuIcon size={22} />
        </button>
        <div className="chat-heading">
          <Users size={22} className="chat-title-icon" aria-hidden />
          <h1 className="chat-title">{t('nav.friends')}</h1>
        </div>
        <nav className="friends-tabs" role="tablist">
          {tabs.map((x) => (
            <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} className={tab === x.id ? 'tab is-active' : 'tab'} onClick={() => setTab(x.id)}>
              {x.label}
              {x.id === 'pending' && pending ? <span className="badge">{pending}</span> : null}
            </button>
          ))}
          <button type="button" role="tab" aria-selected={tab === 'add'} className={tab === 'add' ? 'tab tab-add is-active' : 'tab tab-add'} onClick={() => setTab('add')}>
            {t('fr.add')}
          </button>
        </nav>
      </header>
      <div className="friends-body">
        <section className="friends-main">
          {tab === 'add' ? (
            <AddFriend />
          ) : (
            <>
              <label className="friends-search">
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('fr.searchPlaceholder')} aria-label={t('fr.searchPlaceholder')} />
                <Search size={18} aria-hidden />
              </label>
              <h2 className="friends-count">{t(countKey[tab], { n: list.length })}</h2>
              {rels === undefined ? (
                <div className="side-skel">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="skel-row" />
                  ))}
                </div>
              ) : list.length === 0 ? (
                <div className="friends-empty">
                  <p>{t(emptyKey[tab])}</p>
                  {tab === 'online' || tab === 'all' ? <Button onClick={() => setTab('add')}>{t('fr.add')}</Button> : null}
                </div>
              ) : (
                <ul className="friend-list">
                  {list.map(({ r, u }) => (
                    <FriendRow key={r.id} r={r} u={u} />
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
        <aside className="active-now">
          <h2 className="side-title">{t('fr.activeNow')}</h2>
          {online.length === 0 ? (
            <p className="active-empty">{t('fr.activeNowEmpty')}</p>
          ) : (
            <ul className="active-list">
              {online.map((u) =>
                u ? (
                  <li key={u.id}>
                    <button type="button" className="active-card" onClick={(e) => showProfilePopover(e.currentTarget, u.id, null, 'left')}>
                      <Avatar user={u} size={32} status />
                      <span className="active-text">
                        <strong>{u.displayName}</strong>
                        <span>{u.customStatus || u.username}</span>
                      </span>
                    </button>
                  </li>
                ) : null,
              )}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}

function FriendRow({ r, u }: { r: Relationship; u: UserProfile | null | undefined }) {
  const t = useT();
  const now = now$.use();
  const pres = presenceOf(u, now);
  const name = u?.displayName ?? '…';
  const message = async () => {
    try {
      navigate(`/channels/@me/${await openDm(r.id)}`);
    } catch (e) {
      toastError(e);
    }
  };
  const sub =
    r.type === 'incoming' ? t('fr.incoming') : r.type === 'outgoing' ? t('fr.outgoing') : r.type === 'blocked' ? t('fr.blocked') : u?.customStatus || t(pres === 'offline' ? 'status.offline' : (`status.${pres}` as Key));
  return (
    <li className="friend-row">
      <button type="button" className="friend-main" onClick={r.type === 'friend' ? message : (e) => showProfilePopover(e.currentTarget, r.id, null, 'right')}>
        <Avatar user={u} size={36} status={r.type === 'friend'} fallbackId={r.id} />
        <span className="friend-text">
          <span className="friend-name">
            {name} <span className="friend-username">{u?.username}</span>
          </span>
          <span className="friend-sub">{sub}</span>
        </span>
      </button>
      <div className="friend-actions">
        {r.type === 'friend' ? (
          <>
            <Tip label={t('fr.message')}>
              <button type="button" className="round-btn" aria-label={t('fr.message')} onClick={message}>
                <MessageCircle size={18} />
              </button>
            </Tip>
            <Tip label={t('c.more')}>
              <button
                type="button"
                className="round-btn"
                aria-label={t('c.more')}
                onClick={(e) =>
                  openMenu(e.currentTarget.getBoundingClientRect(), [
                    {
                      label: t('fr.removeFriend'),
                      danger: true,
                      onSelect: async () => {
                        if (await confirmDialog({ title: t('fr.removeFriend'), body: t('fr.removeConfirm', { name }), danger: true, confirmLabel: t('c.remove') })) removeRelationship(r.id).catch(toastError);
                      },
                    },
                    { label: t('fr.block'), danger: true, onSelect: () => blockUser(r.id).catch(toastError) },
                  ], 'end')
                }
              >
                <MoreVertical size={18} />
              </button>
            </Tip>
          </>
        ) : r.type === 'incoming' ? (
          <>
            <Tip label={t('fr.accept')}>
              <button type="button" className="round-btn is-good" aria-label={t('fr.accept')} onClick={() => acceptFriend(r.id).catch(toastError)}>
                <Check size={18} />
              </button>
            </Tip>
            <Tip label={t('fr.decline')}>
              <button type="button" className="round-btn is-bad" aria-label={t('fr.decline')} onClick={() => removeRelationship(r.id).catch(toastError)}>
                <X size={18} />
              </button>
            </Tip>
          </>
        ) : r.type === 'outgoing' ? (
          <Tip label={t('fr.cancel')}>
            <button type="button" className="round-btn is-bad" aria-label={t('fr.cancel')} onClick={() => removeRelationship(r.id).catch(toastError)}>
              <X size={18} />
            </button>
          </Tip>
        ) : (
          <Button size="sm" variant="secondary" onClick={() => unblockUser(r.id).catch(toastError)}>
            {t('fr.unblock')}
          </Button>
        )}
      </div>
    </li>
  );
}

export function AddFriend() {
  const t = useT();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await sendFriendRequest(name);
      const info = RESULT[r.result];
      setMsg({ text: t(info.key, { name: name.trim().replace(/^@/, '') }), ok: info.ok });
      if (info.ok) setName('');
    } catch (e2) {
      toastError(e2);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="add-friend">
      <h2>{t('fr.addTitle')}</h2>
      <p className="muted">{t('fr.addSub')}</p>
      <form className={['add-friend-form', msg && (msg.ok ? 'is-ok' : 'is-bad')].filter(Boolean).join(' ')} onSubmit={submit}>
        <input
          className="add-friend-input"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setMsg(null);
          }}
          placeholder={t('fr.addPlaceholder')}
          aria-label={t('fr.addPlaceholder')}
          autoFocus
          dir="ltr"
          spellCheck={false}
          autoComplete="off"
        />
        <Button type="submit" size="sm" loading={busy} disabled={!name.trim()}>
          {t('fr.send')}
        </Button>
      </form>
      {msg ? (
        <p className={msg.ok ? 'form-success' : 'form-error'} role="status">
          {msg.text}
        </p>
      ) : null}
    </div>
  );
}
