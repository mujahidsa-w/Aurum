import { BadgeCheck, ChevronRight, Crown, Gem, Gift as GiftIcon, MessageCircle, Plus, UserCheck, UserPlus, X } from 'lucide-react';
import { VerifyButton } from '../components/Report';
import { openGiftPicker } from '../components/Gifts';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Avatar } from '../components/Avatar';
import { Aura, auraOf, BadgeIcon, BannerArt, legendOf, nameColorOf, nameFxOf, themeVars } from '../components/Cosmetics';
import { LegendScene } from '../components/Legend';
import { Button, closePopover, confirmDialog, copyText, Field, isTouch, Modal, openMenu, openPopover, Portal, Tip, toast, toastError, type MenuItem } from '../components/ui';
import { banMember, blockUser, kickMember, logMod, timeoutMember, openDm, removeRelationship, requestFriend, sendMessage, setMemberRoles, unblockUser, acceptFriend } from '../data/api';
import { displayNameIn, permsFor, roleColor, useMember, useRelationshipMap, useServer, useUser } from '../data/hooks';
import { myUid, usePresence } from '../data/session';
import { dmTarget, type Member, type Server, type UserProfile } from '../data/types';
import { useT, t as tr } from '../lib/i18n';
import { navigate } from '../lib/router';
import { createStore } from '../lib/store';
import { formatDate } from '../lib/time';
import { insertIntoComposer, openOverlay } from './state';
import { FocusLine } from './Focus';
import { ProfileExtras } from './ProfilePlus';

function statusLabel(p: string) {
  return tr(p === 'offline' ? 'status.offline' : (`status.${p}` as 'status.online'));
}

export function ProfileCard({ userId, serverId, onClose, full, inDm }: { userId: string; serverId?: string | null; onClose?: () => void; full?: boolean; inDm?: boolean }) {
  const t = useT();
  const user = useUser(userId);
  const server = useServer(serverId ?? null);
  const member = useMember(serverId ?? null, userId);
  const myMember = useMember(serverId ?? null, myUid());
  const rels = useRelationshipMap();
  const presence = usePresence(user);
  const [msg, setMsg] = useState('');
  const me = myUid();
  const isMe = userId === me;
  const rel = rels.get(userId);
  const perms = permsFor(server, myMember);

  if (user === undefined) return <div className={full ? 'profile is-full is-loading' : 'profile is-loading'} />;
  if (user === null) return null;

  const openPage = () => {
    onClose?.();
    navigate(`/channels/@me/profile?u=${userId}`);
  };

  const sendDm = async () => {
    const text = msg.trim();
    try {
      const id = await openDm(userId);
      if (text) await sendMessage(dmTarget(id), { content: text });
      onClose?.();
      navigate(`/channels/@me/${id}`);
    } catch (e) {
      toastError(e);
    }
  };

  const friendAction = async () => {
    try {
      if (rel === 'incoming') {
        await acceptFriend(userId);
        toast(t('fr.accepted', { name: user.displayName }), 'success');
      } else {
        const r = await requestFriend(userId);
        if (r.result === 'sent') toast(t('fr.sent', { name: user.displayName }), 'success');
        else if (r.result === 'accepted') toast(t('fr.accepted', { name: user.displayName }), 'success');
        else if (r.result === 'cannot') toast(t('fr.cannot'), 'error');
      }
    } catch (e) {
      toastError(e);
    }
  };

  const roles = server && member ? member.roles.map((r) => ({ id: r, ...server.roles[r] })).filter((r) => r.name).sort((a, b) => b.position - a.position) : [];
  const canRoles = !!server && perms.has('manageRoles') && Object.keys(server.roles).length > 0;
  const name = displayNameIn(user, member);
  const color = roleColor(server, member) ?? nameColorOf(user);
  const theme = themeVars(user);
  const aura = auraOf(user);
  const legend = legendOf(user);

  return (
    <div
      className={['profile', full && 'is-full', (theme || aura) && 'has-theme', aura && 'has-aura', legend && 'has-legend'].filter(Boolean).join(' ')}
      style={{ '--banner': user.bannerColor, ...theme, ...aura?.style } as CSSProperties}
    >
      {/* A legendary effect is real footage behind the whole card; otherwise the background effect. */}
      {legend ? (
        <div className="profile-legend">
          <LegendScene fx={legend} />
        </div>
      ) : (
        <Aura user={user} />
      )}
      <div className="profile-banner">{legend ? null : <BannerArt user={user} image={user.banner} />}</div>
      <div className="profile-top">
        <button type="button" className="profile-avatar" aria-label={t('pf.openProfile')} onClick={openPage}>
          <Avatar user={user} size={full ? 104 : 84} status />
        </button>
        <div className="profile-actions">
          {!isMe && rel !== 'blocked' ? (
            rel === 'friend' ? (
              <Tip label={t('pf.friends')}>
                <span className="profile-chip">
                  <UserCheck size={16} aria-hidden /> {t('pf.friends')}
                </span>
              </Tip>
            ) : rel === 'outgoing' ? (
              <span className="profile-chip">{t('pf.pending')}</span>
            ) : (
              <Button size="sm" onClick={friendAction}>
                <UserPlus size={16} aria-hidden />
                {rel === 'incoming' ? t('fr.accept') : t('pf.addFriend')}
              </Button>
            )
          ) : null}
          {!isMe && rel !== 'blocked' ? (
            <Tip label={t('gift.title')}>
              <Button
                size="sm"
                variant="secondary"
                className="profile-gift"
                aria-label={t('gift.title')}
                onClick={async () => {
                  try {
                    const id = await openDm(userId);
                    onClose?.();
                    openGiftPicker(dmTarget(id), userId);
                  } catch (e) {
                    toastError(e);
                  }
                }}
              >
                <GiftIcon size={16} aria-hidden />
              </Button>
            </Tip>
          ) : null}
          {isMe ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                onClose?.();
                openOverlay({ kind: 'userSettings', tab: 'profile' });
              }}
            >
              {t('pf.editProfile')}
            </Button>
          ) : null}
        </div>
      </div>
      <div className="profile-body">
        <h3 className={['profile-name', nameFxOf(user)].filter(Boolean).join(' ')} style={color ? { color } : undefined}>
          {name}
          {user.verified ? <BadgeCheck size={17} className="verified" aria-label={t('vp.verified')} /> : null}
          {server?.ownerId === userId ? <Crown size={16} className="owner-crown" aria-label={t('ss.owner')} /> : null}
          <BadgeIcon id={user.cosmetics?.badge} size={17} />
          {user.premium ? <Gem size={15} className="premium-mark" aria-label={t('pr.title')} /> : null}
        </h3>
        <button type="button" className="profile-username" onClick={() => copyText(user.username)} title={t('pf.copyUsername')}>
          {user.username}
          {user.pronouns ? <span className="profile-pronouns"> · {user.pronouns}</span> : null}
        </button>
        <p className="profile-status">
          <span className={`status-dot status-${presence}`} style={{ '--dot': '8px' } as CSSProperties} aria-hidden /> {statusLabel(presence)}
          {user.customStatus ? <span className="profile-custom"> — {user.customStatus}</span> : null}
        </p>
        <FocusLine user={user} />
        <div className="profile-open-row">
          <button type="button" className="profile-open" onClick={openPage}>
            {t('pf.openProfile')}
            <ChevronRight size={16} className="flip-rtl" aria-hidden />
          </button>
          {!isMe ? <VerifyButton uid={userId} on={!!user.verified} /> : null}
        </div>
        <ProfileExtras user={user} />
        {user.about ? (
          <section className="profile-section">
            <h4>{t('pf.about')}</h4>
            <p className="profile-about" dir="auto">
              {user.about}
            </p>
          </section>
        ) : null}
        <section className="profile-section profile-dates">
          <div>
            <h4>{t('pf.memberSince')}</h4>
            <p>{user.createdAt ? formatDate(user.createdAt) : '—'}</p>
          </div>
          {member?.joinedAt && server ? (
            <div>
              <h4>{server.name}</h4>
              <p>{formatDate(member.joinedAt)}</p>
            </div>
          ) : null}
        </section>
        {server && member ? (
          <section className="profile-section">
            <h4>{t('pf.roles')}</h4>
            <div className="role-pills">
              {roles.map((r) => (
                <span key={r.id} className="role-pill" style={{ '--role': r.color || 'var(--text-3)' } as CSSProperties}>
                  <span className="role-pill-dot" aria-hidden />
                  {r.name}
                  {canRoles ? (
                    <button type="button" className="role-pill-x" aria-label={t('c.remove')} onClick={() => setMemberRoles(server.id, userId, member.roles.filter((x) => x !== r.id)).catch(toastError)}>
                      <X size={12} />
                    </button>
                  ) : null}
                </span>
              ))}
              {canRoles ? (
                <button
                  type="button"
                  className="role-pill role-pill-add"
                  aria-label={t('ss.addRole')}
                  onClick={(e) =>
                    openMenu(
                      e.currentTarget.getBoundingClientRect(),
                      Object.entries(server.roles)
                        .sort(([, a], [, b]) => b.position - a.position)
                        .map(([rid, r]) => ({
                          label: r.name,
                          color: r.color,
                          checked: member.roles.includes(rid),
                          keepOpen: false,
                          onSelect: () => setMemberRoles(server.id, userId, member.roles.includes(rid) ? member.roles.filter((x) => x !== rid) : [...member.roles, rid]).catch(toastError),
                        })),
                    )
                  }
                >
                  <Plus size={14} />
                </button>
              ) : roles.length === 0 ? (
                <span className="muted">{t('pf.noRoles')}</span>
              ) : null}
            </div>
          </section>
        ) : null}
        {!isMe && !inDm && rel !== 'blocked' ? (
          <form
            className="profile-dm"
            onSubmit={(e) => {
              e.preventDefault();
              sendDm();
            }}
          >
            <input className="input" value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={t('pf.message', { name: user.username })} aria-label={t('pf.sendMessage')} dir="auto" />
            <Tip label={t('pf.sendMessage')}>
              <button type="submit" className="icon-btn" aria-label={t('pf.sendMessage')}>
                <MessageCircle size={18} />
              </button>
            </Tip>
          </form>
        ) : null}
        {!isMe ? (
          <div className="profile-more">
            <button
              type="button"
              className="btn btn-link btn-sm"
              onClick={async () => {
                if (rel === 'blocked') await unblockUser(userId).catch(toastError);
                else if (await confirmDialog({ title: t('fr.block'), body: user.displayName, danger: true, confirmLabel: t('fr.block') })) await blockUser(userId).catch(toastError);
              }}
            >
              {rel === 'blocked' ? t('fr.unblock') : t('fr.block')}
            </button>
            {rel === 'friend' ? (
              <button
                type="button"
                className="btn btn-link btn-sm"
                onClick={async () => {
                  if (await confirmDialog({ title: t('fr.removeFriend'), body: t('fr.removeConfirm', { name: user.displayName }), danger: true, confirmLabel: t('c.remove') }))
                    removeRelationship(userId).catch(toastError);
                }}
              >
                {t('fr.removeFriend')}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function ProfileModal({ userId, serverId, onClose }: { userId: string; serverId?: string | null; onClose: () => void }) {
  if (onPhone()) return <ProfileSheet userId={userId} serverId={serverId ?? null} onClose={onClose} />;
  return (
    <Modal open onClose={onClose} bare size="sm" className="profile-modal">
      <ProfileCard userId={userId} serverId={serverId} onClose={onClose} full />
    </Modal>
  );
}

export function memberMenu(e: React.MouseEvent, opts: { server: Server; member: Member; user: UserProfile | null | undefined; myMember: Member | null | undefined; extra?: MenuItem[] }) {
  const { server, member, user, myMember, extra } = opts;
  const me = myUid();
  const perms = permsFor(server, myMember);
  const name = user?.displayName ?? member.uid;
  const items: MenuItem[] = [
    { label: tr('pf.viewProfile'), onSelect: () => openOverlay({ kind: 'profile', userId: member.uid, serverId: server.id }) },
    { label: tr('pf.mention'), onSelect: () => user && insertIntoComposer(`@${user.username} `) },
  ];
  if (member.uid !== me) {
    items.push({
      label: tr('fr.message'),
      onSelect: async () => {
        try {
          navigate(`/channels/@me/${await openDm(member.uid)}`);
        } catch (err) {
          toastError(err);
        }
      },
    });
  }
  if (perms.has('manageRoles') && Object.keys(server.roles).length) {
    items.push({ separator: true });
    for (const [rid, r] of Object.entries(server.roles).sort(([, a], [, b]) => b.position - a.position)) {
      items.push({
        label: r.name,
        color: r.color,
        checked: member.roles.includes(rid),
        keepOpen: false,
        onSelect: () => setMemberRoles(server.id, member.uid, member.roles.includes(rid) ? member.roles.filter((x) => x !== rid) : [...member.roles, rid]).catch(toastError),
      });
    }
  }
  if (member.uid !== me && member.uid !== server.ownerId && (perms.has('kick') || perms.has('ban'))) {
    items.push({ separator: true });
    if (perms.has('kick'))
      items.push(
        member.timeoutUntil > Date.now()
          ? { label: tr('menu.untimeout'), onSelect: () => timeoutMember(server.id, member.uid, name, 0, null).then(() => toast(tr('cmd.untimeout.done', { name }), 'success'), toastError) }
          : { label: tr('menu.timeout'), onSelect: () => openOverlay({ kind: 'timeout', serverId: server.id, uid: member.uid, name }) },
      );
    if (perms.has('kick'))
      items.push({
        label: tr('pf.kick', { name }),
        danger: true,
        onSelect: async () => {
          if (await confirmDialog({ title: tr('pf.kick', { name }), body: tr('pf.kickConfirm', { name }), danger: true, confirmLabel: tr('c.confirm') })) kickMember(server.id, member.uid).then(() => logMod(null, server.id, { a: 'kick', u: member.uid, n: name }), toastError);
        },
      });
    if (perms.has('ban')) items.push({ label: tr('pf.ban', { name }), danger: true, onSelect: () => banPrompt(server.id, member.uid, name) });
  }
  if (extra?.length) items.push({ separator: true }, ...extra);
  items.push({ separator: true });
  items.push({ label: tr('msg.copyId'), onSelect: () => copyText(member.uid) });
  openMenu(e, items);
}

export function showProfilePopover(anchor: Element, userId: string, serverId: string | null, side: 'left' | 'right' = 'left') {
  if (onPhone()) sheet$.set({ userId, serverId, key: ++sheetKey });
  else openPopover(anchor, <ProfileCard userId={userId} serverId={serverId} onClose={closePopover} />, side);
}

// ---------- On phones: someone's profile comes up over half the screen ----------
const onPhone = () => isTouch() || window.matchMedia('(max-width: 720px)').matches;
const sheet$ = createStore<{ userId: string; serverId: string | null; key: number } | null>(null);
let sheetKey = 0;
const closeProfileSheet = () => sheet$.set(null);

export function ProfileSheetHost() {
  const s = sheet$.use();
  return s ? <ProfileSheet key={s.key} userId={s.userId} serverId={s.serverId} onClose={closeProfileSheet} /> : null;
}

/** Half the screen; drag the handle (or scroll the card) up for all of it, down to close. */
function ProfileSheet({ userId, serverId, onClose }: { userId: string; serverId: string | null; onClose: () => void }) {
  const t = useT();
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; dy: number } | null>(null);
  const [tall, setTall] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.menu,.modal-backdrop')) return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  const shift = (dy: number) => {
    if (panel.current) panel.current.style.transform = dy ? `translateY(${dy}px)` : '';
  };
  return (
    <Portal>
      <div className="psheet-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
        <div ref={panel} className={tall ? 'psheet is-tall' : 'psheet'} role="dialog" aria-modal="true" aria-label={t('pf.viewProfile')}>
          <div
            className="psheet-grip"
            onPointerDown={(e) => {
              drag.current = { y: e.clientY, dy: 0 };
              (e.target as Element).setPointerCapture?.(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              drag.current.dy = e.clientY - drag.current.y;
              shift(Math.max(drag.current.dy, tall ? 0 : -24));
            }}
            onPointerUp={() => {
              const d = drag.current;
              drag.current = null;
              shift(0);
              if (!d) return;
              if (d.dy < -40) setTall(true);
              else if (d.dy > 70) {
                if (tall) setTall(false);
                else onClose();
              } else if (Math.abs(d.dy) < 6) setTall((v) => !v);
            }}
          >
            <span />
          </div>
          <div
            className="psheet-body"
            onScroll={(e) => {
              if (!tall && e.currentTarget.scrollTop > 24) setTall(true);
            }}
          >
            <ProfileCard userId={userId} serverId={serverId} onClose={onClose} full />
          </div>
        </div>
      </div>
    </Portal>
  );
}

// Ban needs a reason, so it gets its own tiny dialog.
const ban$ = createStore<{ sid: string; uid: string; name: string } | null>(null);
function banPrompt(sid: string, uid: string, name: string) {
  ban$.set({ sid, uid, name });
}
export function BanHost() {
  const b = ban$.use();
  const t = useT();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  if (!b) return null;
  return (
    <Modal
      open
      onClose={() => ban$.set(null)}
      size="sm"
      title={t('pf.ban', { name: b.name })}
      sub={t('pf.banConfirm', { name: b.name })}
      footer={
        <>
          <Button variant="ghost" onClick={() => ban$.set(null)}>
            {t('c.cancel')}
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await banMember(b.sid, b.uid, reason);
                logMod(null, b.sid, { a: 'ban', u: b.uid, n: b.name, v: reason.slice(0, 200) });
                ban$.set(null);
                setReason('');
              } catch (e) {
                toastError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('pf.ban', { name: b.name })}
          </Button>
        </>
      }
    >
      <Field label={t('pf.banReason')} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} hint={t('c.optional')} autoFocus />
    </Modal>
  );
}
