// Room and category settings: overview, who can see and write, moderation. Plus the
// long-press / right-click menus on rooms and categories, and the timeout dialog.
import { ArrowDown, ArrowUp, Eye, Hash, Link2, Lock, LockOpen, Megaphone, MessagesSquare, Settings, ShieldCheck, Trash2, UserPlus, Volume2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { Button, confirmDialog, copyText, Field, Modal, openMenu, openSheet, closeSheet, isTouch, SheetGroup, SheetItem, Switch, TextArea, toast, toastError, type MenuItem } from '../components/ui';
import { deleteChannel, purgeMessages, saveCategory, setRoomLocked, timeoutMember, typingSlug, updateChannel, updateServer, slugChannel, reorderChannels, type ChannelPatch } from '../data/api';
import { permsFor, useChannels, useMember, useServer } from '../data/hooks';
import { myUid } from '../data/session';
import { channelTarget, type Access, type Category, type Channel, type Server } from '../data/types';
import { haptic } from '../lib/haptics';
import { useT } from '../lib/i18n';
import { publicOrigin } from '../lib/native';
import { navigate } from '../lib/router';
import { formatSeconds } from './Commands';
import { orderChannels } from './Sidebars';
import { closeOverlay, openOverlay } from './state';
import { SaveBar, SettingsFrame } from './UserSettings';

const SLOWMODES = [0, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 21600];

// ---------- menus: a sheet on phones, a menu with a mouse ----------
/** Show these actions: a bottom sheet on touch screens, a menu next to the pointer otherwise. */
export function showActions(at: { clientX: number; clientY: number } | DOMRect, title: ReactNode, items: MenuItem[]) {
  if (isTouch()) {
    const groups: MenuItem[][] = [[]];
    for (const it of items) {
      if (it.separator) groups.push([]);
      else groups[groups.length - 1].push(it);
    }
    openSheet(
      <>
        <p className="sheet-title">{title}</p>
        {groups
          .filter((g) => g.length)
          .map((g, i) => (
            <SheetGroup key={i}>
              {g.map((it) => (
                <SheetItem
                  key={it.label}
                  icon={it.icon ?? null}
                  label={it.label ?? ''}
                  danger={it.danger}
                  onSelect={() => {
                    closeSheet();
                    it.onSelect?.({} as React.MouseEvent);
                  }}
                />
              ))}
            </SheetGroup>
          ))}
      </>,
    );
  } else openMenu(at, items);
}

/** Hold a finger on something to open its menu (and swallow the tap that follows). */
export function useLongPress(onLong: (point: { clientX: number; clientY: number }) => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  return {
    onTouchStart: (e: React.TouchEvent) => {
      const p = e.touches[0];
      start.current = { x: p.clientX, y: p.clientY };
      fired.current = false;
      cancel();
      timer.current = setTimeout(() => {
        fired.current = true;
        haptic('press');
        onLong({ clientX: p.clientX, clientY: p.clientY });
      }, 450);
    },
    onTouchMove: (e: React.TouchEvent) => {
      const p = e.touches[0];
      if (start.current && Math.hypot(p.clientX - start.current.x, p.clientY - start.current.y) > 10) cancel();
    },
    onTouchEnd: (e: React.TouchEvent) => {
      cancel();
      if (fired.current) e.preventDefault();
    },
    onTouchCancel: cancel,
    onClickCapture: (e: React.MouseEvent) => {
      if (fired.current) {
        e.preventDefault();
        e.stopPropagation();
        fired.current = false;
      }
    },
  };
}

interface RoomMenuCtx {
  server: Server;
  channel: Channel;
  channels: Channel[];
  canManage: boolean;
  canModerate: boolean;
  t: ReturnType<typeof useT>;
  markRead: () => void;
}
export function roomMenuItems({ server, channel: ch, channels, canManage, canModerate, t, markRead }: RoomMenuCtx): MenuItem[] {
  const sid = server.id;
  const target = channelTarget(sid, ch.id);
  const items: MenuItem[] = [
    { label: t('menu.markRead'), icon: <Eye size={16} />, onSelect: markRead },
    { label: t('menu.copyLink'), icon: <Link2 size={16} />, onSelect: () => copyText(`${publicOrigin()}/channels/${sid}/${ch.id}`) },
    { label: t('menu.invite'), icon: <UserPlus size={16} />, onSelect: () => openOverlay({ kind: 'invite', serverId: sid }) },
  ];
  if (canManage || canModerate) items.push({ separator: true });
  if (canManage) {
    items.push({ label: t('menu.roomSettings'), icon: <Settings size={16} />, onSelect: () => openOverlay({ kind: 'roomSettings', serverId: sid, channelId: ch.id }) });
    if (ch.type !== 'voice')
      items.push({
        label: ch.locked ? t('menu.unlock') : t('menu.lock'),
        icon: ch.locked ? <LockOpen size={16} /> : <Lock size={16} />,
        onSelect: () => setRoomLocked(target, !ch.locked).then(() => toast(ch.locked ? t('cmd.unlock.done') : t('cmd.lock.done'), 'success'), toastError),
      });
  }
  if (canModerate && ch.type !== 'voice' && ch.type !== 'forum')
    items.push({ label: t('menu.clear'), icon: <Trash2 size={16} />, onSelect: () => openOverlay({ kind: 'roomSettings', serverId: sid, channelId: ch.id, tab: 'moderation' }) });
  if (canManage) {
    const move = async (dir: -1 | 1) => {
      const known = new Set(server.categories.map((c) => c.id));
      const groupOf = (c: Channel) => (c.categoryId && known.has(c.categoryId) ? c.categoryId : null);
      const ordered = orderChannels(channels, server.categories);
      const i = ordered.findIndex((c) => c.id === ch.id);
      let j = i + dir;
      while (j >= 0 && j < ordered.length && groupOf(ordered[j]) !== groupOf(ch)) j += dir;
      if (i < 0 || j < 0 || j >= ordered.length) return;
      [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
      await reorderChannels(sid, ordered.map((c) => ({ id: c.id, categoryId: groupOf(c) }))).catch(toastError);
    };
    items.push({ separator: true });
    items.push({ label: t('menu.moveUp'), icon: <ArrowUp size={16} />, onSelect: () => move(-1) });
    items.push({ label: t('menu.moveDown'), icon: <ArrowDown size={16} />, onSelect: () => move(1) });
    items.push({ separator: true });
    items.push({
      label: t('menu.deleteRoom'),
      icon: <Trash2 size={16} />,
      danger: true,
      onSelect: async () => {
        if (await confirmDialog({ title: t('ch.delete'), body: t('ch.deleteConfirm', { name: ch.name }), danger: true, confirmLabel: t('c.delete') })) deleteChannel(sid, ch.id).catch(toastError);
      },
    });
  }
  return items;
}

interface CatMenuCtx {
  server: Server;
  category: Category;
  channels: Channel[];
  canManage: boolean;
  collapsed: boolean;
  onToggle: () => void;
  markRead: () => void;
  t: ReturnType<typeof useT>;
}
export function categoryMenuItems({ server, category, channels, canManage, collapsed, onToggle, markRead, t }: CatMenuCtx): MenuItem[] {
  const sid = server.id;
  const items: MenuItem[] = [
    { label: t('menu.markCatRead'), icon: <Eye size={16} />, onSelect: markRead },
    { label: collapsed ? t('menu.expand') : t('menu.collapse'), onSelect: onToggle },
  ];
  if (!canManage) return items;
  const idx = server.categories.findIndex((c) => c.id === category.id);
  const moveCat = (dir: -1 | 1) => {
    const list = [...server.categories];
    const j = idx + dir;
    if (j < 0 || j >= list.length) return;
    [list[idx], list[j]] = [list[j], list[idx]];
    updateServer(sid, { categories: list }).catch(toastError);
  };
  items.push(
    { separator: true },
    { label: t('menu.catSettings'), icon: <Settings size={16} />, onSelect: () => openOverlay({ kind: 'categorySettings', serverId: sid, categoryId: category.id }) },
    { label: t('menu.newRoom'), icon: <Hash size={16} />, onSelect: () => openOverlay({ kind: 'channel', serverId: sid, categoryId: category.id }) },
    { label: t('menu.moveUp'), icon: <ArrowUp size={16} />, onSelect: () => moveCat(-1) },
    { label: t('menu.moveDown'), icon: <ArrowDown size={16} />, onSelect: () => moveCat(1) },
    { separator: true },
    {
      label: t('menu.deleteCat'),
      icon: <Trash2 size={16} />,
      danger: true,
      onSelect: async () => {
        if (await confirmDialog({ title: t('ch.deleteCategory'), body: t('ch.deleteCategoryConfirm', { name: category.name }), danger: true, confirmLabel: t('c.delete') })) {
          try {
            const inCat = channels.filter((c) => c.categoryId === category.id);
            await updateServer(sid, { categories: server.categories.filter((c) => c.id !== category.id) });
            if (inCat.length) await reorderChannels(sid, orderChannels(channels, server.categories).map((c) => ({ id: c.id, categoryId: c.categoryId === category.id ? null : c.categoryId })));
          } catch (err) {
            toastError(err);
          }
        }
      },
    },
  );
  return items;
}

// ---------- who can see / write ----------
function AccessPicker({ label, value, roles, onChange, server, writers }: { label: string; value: Access; roles: string[]; onChange: (v: Access, roles: string[]) => void; server: Server; writers?: boolean }) {
  const t = useT();
  const all = Object.entries(server.roles).sort(([, a], [, b]) => b.position - a.position);
  const opts: { id: Access; title: string; sub: string }[] = [
    { id: 'all', title: writers ? t('rs.writersAll') : t('rs.everyone'), sub: writers ? t('rs.writersAllSub') : t('rs.everyoneSub') },
    { id: 'roles', title: t('rs.roles'), sub: t('rs.rolesSub') },
    { id: 'admins', title: t('rs.admins'), sub: t('rs.adminsSub') },
  ];
  return (
    <fieldset className="access-picker">
      <legend className="settings-sub">{label}</legend>
      <div className="radio-cards">
        {opts.map((o) => (
          <label key={o.id} className={value === o.id ? 'radio-card is-on' : 'radio-card'}>
            <input type="radio" name={label} checked={value === o.id} onChange={() => onChange(o.id, roles)} />
            {o.id === 'all' ? <Eye size={20} aria-hidden /> : o.id === 'roles' ? <ShieldCheck size={20} aria-hidden /> : <Lock size={20} aria-hidden />}
            <span>
              <strong>{o.title}</strong>
              <small>{o.sub}</small>
            </span>
          </label>
        ))}
      </div>
      {value === 'roles' ? (
        all.length ? (
          <div className="role-checks">
            {all.map(([rid, r]) => (
              <label key={rid} className={roles.includes(rid) ? 'role-check is-on' : 'role-check'} style={{ '--role': r.color || 'var(--text-3)' } as React.CSSProperties}>
                <input type="checkbox" checked={roles.includes(rid)} onChange={(e) => onChange('roles', e.target.checked ? [...roles, rid] : roles.filter((x) => x !== rid))} />
                <span className="role-pill-dot" aria-hidden />
                {r.name}
              </label>
            ))}
            {!roles.length ? <p className="field-error">{t('rs.pickRole')}</p> : null}
          </div>
        ) : (
          <p className="field-hint">{t('rs.noRoles')}</p>
        )
      ) : null}
    </fieldset>
  );
}

// ---------- room settings ----------
export function RoomSettings({ serverId, channelId, tab }: { serverId: string; channelId: string; tab?: string }) {
  const t = useT();
  const server = useServer(serverId);
  const channels = useChannels(serverId);
  const member = useMember(serverId, myUid());
  const room = channels?.find((c) => c.id === channelId);
  const [active, setActive] = useState(tab ?? 'overview');
  const perms = permsFor(server, member);
  if (!server || !room) return null;
  const nav = [
    { id: 'overview', label: t('rs.overview'), group: `#${room.name}` },
    { id: 'permissions', label: t('rs.permissions'), group: `#${room.name}` },
    ...(room.type !== 'voice' ? [{ id: 'moderation', label: t('rs.moderation'), group: `#${room.name}` }] : []),
    {
      id: 'delete',
      label: t('rs.delete'),
      danger: true,
      onSelect: async () => {
        if (await confirmDialog({ title: t('ch.delete'), body: t('ch.deleteConfirm', { name: room.name }), danger: true, confirmLabel: t('c.delete') })) {
          closeOverlay();
          await deleteChannel(serverId, room.id).catch(toastError);
          navigate(`/channels/${serverId}/home`);
        }
      },
    },
  ];
  return (
    <SettingsFrame nav={perms.has('manageChannels') ? nav : nav.filter((n) => n.id === 'moderation')} active={active} onNav={setActive}>
      {active === 'overview' ? <RoomOverview server={server} room={room} key={room.id} /> : null}
      {active === 'permissions' ? <RoomPermissions server={server} room={room} key={room.id} /> : null}
      {active === 'moderation' ? <RoomModeration server={server} room={room} /> : null}
    </SettingsFrame>
  );
}

function RoomOverview({ server, room }: { server: Server; room: Channel }) {
  const t = useT();
  const initial = useMemo(() => ({ name: room.name, topic: room.topic, slowmode: room.slowmode, categoryId: room.categoryId, tags: room.tags.join(', ') }), [room]);
  const [d, setD] = useState(initial);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(d) !== JSON.stringify(initial);
  const Icon = room.type === 'announcement' ? Megaphone : room.type === 'voice' ? Volume2 : room.type === 'forum' ? MessagesSquare : Hash;
  return (
    <section>
      <h2 className="settings-title">{t('rs.overview')}</h2>
      <div className="stack">
        <Field label={t('ch.name')} value={d.name} onChange={(e) => setD({ ...d, name: typingSlug(e.target.value) })} lead={<Icon size={16} />} maxLength={100} />
        {room.type !== 'voice' ? <TextArea label={t('ch.topic')} value={d.topic} onChange={(e) => setD({ ...d, topic: e.target.value })} maxLength={1024} rows={3} dir="auto" /> : null}
        <div className="field">
          <label className="field-label" htmlFor="room-cat">
            {t('ch.category')}
          </label>
          <select id="room-cat" className="input" value={d.categoryId ?? ''} onChange={(e) => setD({ ...d, categoryId: e.target.value || null })}>
            <option value="">{t('ch.noCategory')}</option>
            {server.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        {room.type !== 'voice' ? (
          <div className="field">
            <label className="field-label" htmlFor="room-slow">
              {t('rs.slowmode')}
            </label>
            <select id="room-slow" className="input" value={d.slowmode} onChange={(e) => setD({ ...d, slowmode: Number(e.target.value) })}>
              {SLOWMODES.map((s) => (
                <option key={s} value={s}>
                  {s ? formatSeconds(s) : t('rs.off')}
                </option>
              ))}
            </select>
            <p className="field-hint">{t('rs.slowmodeSub')}</p>
          </div>
        ) : null}
        {room.type === 'forum' ? <Field label={t('ch.tags')} value={d.tags} onChange={(e) => setD({ ...d, tags: e.target.value })} maxLength={400} /> : null}
      </div>
      <SaveBar
        show={dirty && !!d.name.replace(/-+$/, '')}
        busy={busy}
        onReset={() => setD(initial)}
        onSave={async () => {
          setBusy(true);
          try {
            const patch: ChannelPatch = { name: slugChannel(d.name.replace(/-+$/, '')), topic: d.topic, slowmode: d.slowmode, categoryId: d.categoryId };
            if (room.type === 'forum') patch.tags = [...new Set(d.tags.split(/[,،]/).map((x) => x.trim().slice(0, 24)).filter(Boolean))].slice(0, 20);
            // Moving into a category it follows: take its view setting.
            const cat = server.categories.find((c) => c.id === d.categoryId);
            if (d.categoryId !== room.categoryId && room.sync && cat) Object.assign(patch, { view: cat.view ?? 'all', viewRoles: cat.viewRoles ?? [] });
            await updateChannel(server.id, room.id, patch);
            toast(t('rs.saved'), 'success');
          } catch (e) {
            toastError(e);
          } finally {
            setBusy(false);
          }
        }}
      />
    </section>
  );
}

function RoomPermissions({ server, room }: { server: Server; room: Channel }) {
  const t = useT();
  const cat = server.categories.find((c) => c.id === room.categoryId) ?? null;
  const initial = useMemo(() => ({ sync: room.sync && !!cat, view: room.view, viewRoles: room.viewRoles, send: room.send, sendRoles: room.sendRoles }), [room, cat]);
  const [d, setD] = useState(initial);
  const [busy, setBusy] = useState(false);
  // Following the category: show (and save) what it says.
  const view = d.sync && cat ? cat.view ?? 'all' : d.view;
  const viewRoles = d.sync && cat ? cat.viewRoles ?? [] : d.viewRoles;
  const dirty = JSON.stringify(d) !== JSON.stringify(initial);
  const invalid = (view === 'roles' && !viewRoles.length) || (d.send === 'roles' && !d.sendRoles.length);
  return (
    <section>
      <h2 className="settings-title">{t('rs.permissions')}</h2>
      {cat ? (
        <div className="settings-switches">
          <Switch checked={d.sync} onChange={(v) => setD({ ...d, sync: v, view: cat.view ?? 'all', viewRoles: cat.viewRoles ?? [] })} label={t('rs.sync')} sub={t('rs.syncSub', { name: cat.name })} />
        </div>
      ) : null}
      <div className={d.sync && cat ? 'is-inherited' : ''}>
        <AccessPicker label={t('rs.whoSees')} value={view} roles={viewRoles} server={server} onChange={(v, r) => setD({ ...d, sync: false, view: v, viewRoles: r })} />
      </div>
      <AccessPicker label={room.type === 'voice' ? t('rs.whoTalks') : t('rs.whoWrites')} value={d.send} roles={d.sendRoles} server={server} writers onChange={(v, r) => setD({ ...d, send: v, sendRoles: r })} />
      <SaveBar
        show={dirty && !invalid}
        busy={busy}
        onReset={() => setD(initial)}
        onSave={async () => {
          setBusy(true);
          try {
            await updateChannel(server.id, room.id, { sync: d.sync, view, viewRoles, send: d.send, sendRoles: d.sendRoles });
            toast(t('rs.saved'), 'success');
          } catch (e) {
            toastError(e);
          } finally {
            setBusy(false);
          }
        }}
      />
    </section>
  );
}

function RoomModeration({ server, room }: { server: Server; room: Channel }) {
  const t = useT();
  const member = useMember(server.id, myUid());
  const perms = permsFor(server, member);
  const [n, setN] = useState(10);
  const [busy, setBusy] = useState(false);
  const target = channelTarget(server.id, room.id);
  return (
    <section>
      <h2 className="settings-title">{t('rs.moderation')}</h2>
      {perms.has('manageChannels') ? (
        <div className="settings-switches">
          <Switch checked={room.locked} onChange={(v) => setRoomLocked(target, v).catch(toastError)} label={t('rs.lock')} sub={t('rs.lockSub')} />
        </div>
      ) : null}
      {perms.has('manageMessages') && room.type !== 'forum' ? (
        <div className="mod-clear">
          <h3 className="settings-sub">{t('rs.clear')}</h3>
          <p className="focus-lead">{t('rs.clearSub')}</p>
          <div className="mod-clear-row">
            <input className="input" type="number" min={1} max={100} value={n} onChange={(e) => setN(Math.max(1, Math.min(100, Number(e.target.value) || 1)))} aria-label={t('cmd.clear.usage')} />
            <Button
              variant="danger"
              loading={busy}
              onClick={async () => {
                if (!(await confirmDialog({ title: t('rs.clear'), body: t('rs.clearConfirm', { n, name: room.name }), danger: true, confirmLabel: t('c.delete') }))) return;
                setBusy(true);
                try {
                  const done = await purgeMessages(target, n);
                  toast(t('cmd.clear.done', { n: done }), 'success');
                } catch (e) {
                  toastError(e);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t('rs.clearBtn', { n })}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

// ---------- category settings ----------
export function CategorySettings({ serverId, categoryId }: { serverId: string; categoryId: string }) {
  const t = useT();
  const server = useServer(serverId);
  const channels = useChannels(serverId);
  const cat = server?.categories.find((c) => c.id === categoryId);
  const [active, setActive] = useState('overview');
  const initial = useMemo(() => ({ name: cat?.name ?? '', view: cat?.view ?? ('all' as Access), viewRoles: cat?.viewRoles ?? [] }), [cat]);
  const [d, setD] = useState(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => setD(initial), [initial]);
  if (!server || !cat || !channels) return null;
  const rooms = channels.filter((c) => c.categoryId === cat.id);
  const following = rooms.filter((c) => c.sync).length;
  const dirty = JSON.stringify(d) !== JSON.stringify(initial);
  const invalid = !d.name.trim() || (d.view === 'roles' && !d.viewRoles.length);
  const save = async (syncAll = false) => {
    setBusy(true);
    try {
      const next: Category = { ...cat, name: d.name.trim().slice(0, 100), view: d.view, viewRoles: d.viewRoles };
      if (syncAll) await Promise.all(rooms.filter((r) => !r.sync).map((r) => updateChannel(server.id, r.id, { sync: true })));
      await saveCategory(server.id, server.categories, next, syncAll ? rooms.map((r) => ({ ...r, sync: true })) : rooms);
      toast(t('cs.saved'), 'success');
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };
  const nav = [
    { id: 'overview', label: t('rs.overview'), group: cat.name },
    { id: 'permissions', label: t('rs.permissions'), group: cat.name },
    {
      id: 'delete',
      label: t('cs.delete'),
      danger: true,
      onSelect: async () => {
        if (await confirmDialog({ title: t('ch.deleteCategory'), body: t('ch.deleteCategoryConfirm', { name: cat.name }), danger: true, confirmLabel: t('c.delete') })) {
          closeOverlay();
          try {
            await updateServer(server.id, { categories: server.categories.filter((c) => c.id !== cat.id) });
            if (rooms.length) await reorderChannels(server.id, orderChannels(channels, server.categories).map((c) => ({ id: c.id, categoryId: c.categoryId === cat.id ? null : c.categoryId })));
          } catch (e) {
            toastError(e);
          }
        }
      },
    },
  ];
  return (
    <SettingsFrame nav={nav} active={active} onNav={setActive}>
      {active === 'overview' ? (
        <section>
          <h2 className="settings-title">{t('rs.overview')}</h2>
          <Field label={t('cs.name')} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} maxLength={100} />
        </section>
      ) : (
        <section>
          <h2 className="settings-title">{t('rs.permissions')}</h2>
          <AccessPicker label={t('cs.whoSees')} value={d.view} roles={d.viewRoles} server={server} onChange={(v, r) => setD({ ...d, view: v, viewRoles: r })} />
          <p className="focus-lead">{t('cs.applies', { n: following, total: rooms.length })}</p>
          {following < rooms.length ? (
            <Button variant="secondary" loading={busy} disabled={invalid} onClick={() => save(true)}>
              {t('cs.syncAll')}
            </Button>
          ) : null}
        </section>
      )}
      <SaveBar show={dirty && !invalid} busy={busy} onReset={() => setD(initial)} onSave={() => save(false)} />
    </SettingsFrame>
  );
}

// ---------- timeout ----------
const TIMEOUTS = [1, 5, 10, 60, 1440, 10080];
export function TimeoutModal({ serverId, uid, name }: { serverId: string; uid: string; name: string }) {
  const t = useT();
  const [mins, setMins] = useState(10);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open
      onClose={closeOverlay}
      title={t('to.title', { name })}
      sub={t('to.sub')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={closeOverlay}>
            {t('c.cancel')}
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await timeoutMember(serverId, uid, name, mins, null, reason);
                toast(t('cmd.timeout.done', { name, time: formatSeconds(mins * 60) }), 'success');
                closeOverlay();
              } catch (e) {
                toastError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('to.go')}
          </Button>
        </>
      }
    >
      <div className="later-presets" role="radiogroup" aria-label={t('to.go')}>
        {TIMEOUTS.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mins === m} className={mins === m ? 'later-preset is-on' : 'later-preset'} onClick={() => setMins(m)}>
            <strong>{formatSeconds(m * 60)}</strong>
          </button>
        ))}
      </div>
      <Field label={t('to.reason')} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
    </Modal>
  );
}

/** A list item or block you can hold for its menu (and right-click with a mouse). */
export function Hold({ as = 'li', onMenu, children, ...rest }: { as?: 'li' | 'div'; onMenu: (at: { clientX: number; clientY: number }) => void; children: ReactNode } & HTMLAttributes<HTMLElement>) {
  const h = useLongPress(onMenu);
  const props = {
    ...rest,
    ...h,
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      onMenu(e);
    },
  };
  return as === 'li' ? <li {...props}>{children}</li> : <div {...props}>{children}</div>;
}
