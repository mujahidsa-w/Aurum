import { ChevronDown, ChevronUp, Crown, MoreVertical, Plus, Search, Trash2, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Avatar, ImagePick } from '../components/Avatar';
import { Button, confirmDialog, Field, Spinner, Switch, TextArea, toast, toastError } from '../components/ui';
import { addServerEmoji, avatarFromFile, deleteServer, deleteServerEmoji, loadAudit, parseModNote, saveRoles, transferOwnership, unbanMember, updateServer } from '../data/api';
import { displayNameIn, isModerator, permsFor, roleColor, useBans, useChannels, useMember, useMembers, useServer, useServerEmojis, useUser, useUsers } from '../data/hooks';
import { WelcomeSettings } from './Community';
import { myUid } from '../data/session';
import { PERMS, type Channel, type Perm, type Role, type Server } from '../data/types';
import { randomId } from '../lib/ids';
import { useT, type Key } from '../lib/i18n';
import { navigate } from '../lib/router';
import { formatDate, formatFull } from '../lib/time';
import { memberMenu } from './Profile';
import { describeMod } from './Message';
import { closeOverlay } from './state';
import { SaveBar, SettingsFrame } from './UserSettings';

const ROLE_COLORS = ['#3ccf8e', '#2bb5a6', '#4aa8ff', '#7a8cff', '#b77dff', '#ff6fb1', '#ff6a5c', '#ff8a4c', '#f2b84b', '#9aa7b2'];

export function ServerSettings({ serverId, tab }: { serverId: string; tab?: string }) {
  const t = useT();
  const server = useServer(serverId);
  const myMember = useMember(serverId, myUid());
  const perms = permsFor(server, myMember);
  const isOwner = server?.ownerId === myUid();
  const channels = useChannels(myMember ? serverId : null);
  const [active, setActive] = useState(tab ?? (perms.has('manageServer') ? 'overview' : 'members'));
  if (!server) return null;
  const nav = [
    ...(perms.has('manageServer') ? [{ id: 'overview', label: t('ss.overview'), group: server.name }] : []),
    ...(perms.has('admin') ? [{ id: 'roles', label: t('ss.roles'), group: server.name }] : []),
    ...(perms.has('manageServer') ? [{ id: 'emoji', label: t('ss.emoji'), group: server.name }] : []),
    ...(perms.has('manageServer') ? [{ id: 'welcome', label: t('wl.settings'), group: server.name }] : []),
    { id: 'members', label: t('ss.members'), group: server.name },
    ...(perms.has('ban') ? [{ id: 'bans', label: t('ss.bans'), group: server.name }] : []),
    ...(isModerator(server, myMember) ? [{ id: 'audit', label: t('audit.title'), group: server.name }] : []),
    ...(isOwner ? [{ id: 'delete', label: t('ss.delete'), danger: true }] : []),
  ];
  return (
    <SettingsFrame nav={nav} active={active} onNav={setActive}>
      {active === 'overview' ? <Overview server={server} /> : null}
      {active === 'roles' ? <Roles server={server} /> : null}
      {active === 'emoji' ? <Emojis server={server} /> : null}
      {active === 'welcome' ? <WelcomeSettings server={server} channels={channels ?? []} /> : null}
      {active === 'members' ? <Members server={server} /> : null}
      {active === 'bans' ? <Bans server={server} /> : null}
      {active === 'audit' ? <AuditLog server={server} channels={channels ?? []} /> : null}
      {active === 'delete' ? <DeleteServer server={server} /> : null}
    </SettingsFrame>
  );
}

const MAX_EMOJI = 50;
function EmojiRow({ server, e }: { server: Server; e: { id: string; name: string; data: string; by: string } }) {
  const t = useT();
  const by = useUser(e.by);
  return (
    <li className="emoji-row">
      <img className="custom-emoji" src={e.data} alt="" width={32} height={32} />
      <code>:{e.name}:</code>
      <span className="emoji-row-by">{by?.displayName ?? '…'}</span>
      <button
        type="button"
        className="icon-btn icon-btn-sm"
        aria-label={t('c.delete')}
        onClick={async () => {
          if (await confirmDialog({ title: t('ss.emojiDelete'), body: t('ss.emojiDeleteBody', { name: e.name }), danger: true, confirmLabel: t('c.delete') }))
            deleteServerEmoji(server.id, e.id).catch(toastError);
        }}
      >
        <Trash2 size={16} />
      </button>
    </li>
  );
}

function Emojis({ server }: { server: Server }) {
  const t = useT();
  const list = useServerEmojis(server.id) ?? [];
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <section>
      <h2 className="settings-title">{t('ss.emoji')}</h2>
      <p className="muted">{t('ss.emojiSub')}</p>
      <div className="emoji-upload">
        <Button loading={busy} disabled={list.length >= MAX_EMOJI} onClick={() => input.current?.click()}>
          <Upload size={16} /> {t('ss.emojiUpload')}
        </Button>
        <span className="muted">{t('ss.emojiCount', { n: list.length, max: MAX_EMOJI })}</span>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          hidden
          onChange={async (e) => {
            const files = Array.from(e.target.files ?? []).slice(0, MAX_EMOJI - list.length);
            e.target.value = '';
            setBusy(true);
            try {
              for (const f of files) await addServerEmoji(server.id, f, f.name.replace(/\.[^.]+$/, ''));
              if (files.length) toast(t('ss.emojiAdded', { n: files.length }), 'success');
            } catch (err) {
              toastError(err);
            } finally {
              setBusy(false);
            }
          }}
        />
      </div>
      {list.length ? (
        <ul className="emoji-list">
          {[...list].sort((a, b) => a.name.localeCompare(b.name)).map((e) => (
            <EmojiRow key={e.id} server={server} e={e} />
          ))}
        </ul>
      ) : (
        <p className="muted">{t('ss.emojiNone')}</p>
      )}
    </section>
  );
}

function Overview({ server }: { server: Server }) {
  const t = useT();
  const initial = { name: server.name, icon: server.icon, description: server.description, public: server.public };
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  return (
    <section>
      <h2 className="settings-title">{t('ss.overview')}</h2>
      <div className="overview-grid">
        <ImagePick value={draft.icon} shape="circle" size={100} label={t('sv.icon')} onPick={async (f) => setDraft({ ...draft, icon: await avatarFromFile(f) })} onClear={() => setDraft({ ...draft, icon: null })} />
        <div className="stack">
          <Field label={t('sv.name')} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={100} />
          <TextArea label={t('sv.description')} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} maxLength={300} count={300} rows={3} placeholder={t('sv.descriptionPlaceholder')} />
        </div>
      </div>
      <div className="settings-switches">
        <Switch checked={draft.public} onChange={(v) => setDraft({ ...draft, public: v })} label={t('sv.public')} sub={t('sv.publicSub')} />
      </div>
      <SaveBar
        show={dirty}
        busy={busy}
        onReset={() => setDraft(initial)}
        onSave={async () => {
          if (!draft.name.trim()) return;
          setBusy(true);
          try {
            await updateServer(server.id, { ...draft, name: draft.name.trim() });
            toast(t('c.saved'), 'success');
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

const PERM_LABEL: Record<Perm, [Key, Key]> = {
  admin: ['ss.perm.admin', 'ss.perm.adminSub'],
  manageServer: ['ss.perm.manageServer', 'ss.perm.manageServerSub'],
  manageChannels: ['ss.perm.manageChannels', 'ss.perm.manageChannelsSub'],
  manageRoles: ['ss.perm.manageRoles', 'ss.perm.manageRolesSub'],
  kick: ['ss.perm.kick', 'ss.perm.kickSub'],
  ban: ['ss.perm.ban', 'ss.perm.banSub'],
  manageMessages: ['ss.perm.manageMessages', 'ss.perm.manageMessagesSub'],
};

function Roles({ server }: { server: Server }) {
  const t = useT();
  const [roles, setRoles] = useState<Record<string, Role>>(server.roles);
  const [selected, setSelected] = useState<string | null>(() => Object.keys(server.roles)[0] ?? null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setRoles(server.roles), [server.roles]);
  const dirty = JSON.stringify(roles) !== JSON.stringify(server.roles);
  const ordered = Object.entries(roles).sort(([, a], [, b]) => b.position - a.position);
  const role = selected ? roles[selected] : null;
  const update = (patch: Partial<Role>) => selected && setRoles({ ...roles, [selected]: { ...roles[selected], ...patch } });
  const move = (id: string, dir: 1 | -1) => {
    const list = ordered.map(([rid]) => rid);
    const i = list.indexOf(id);
    const j = i - dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    const next: Record<string, Role> = {};
    list.forEach((rid, k) => (next[rid] = { ...roles[rid], position: list.length - k }));
    setRoles(next);
  };
  return (
    <section>
      <h2 className="settings-title">{t('ss.roles')}</h2>
      <p className="muted">{t('ss.everyone')}</p>
      <div className="roles-layout">
        <div className="roles-list">
          <Button
            size="sm"
            onClick={() => {
              const id = randomId(8);
              const max = Math.max(0, ...Object.values(roles).map((r) => r.position));
              setRoles({ ...roles, [id]: { name: t('ss.newRole'), color: ROLE_COLORS[Object.keys(roles).length % ROLE_COLORS.length], position: max + 1, hoist: false, perms: [] } });
              setSelected(id);
            }}
          >
            <Plus size={16} aria-hidden />
            {t('ss.newRole')}
          </Button>
          {ordered.length === 0 ? <p className="muted">{t('ss.noRoles')}</p> : null}
          <ul>
            {ordered.map(([id, r], i) => (
              <li key={id} className={selected === id ? 'role-item is-active' : 'role-item'}>
                <button type="button" className="role-item-btn" onClick={() => setSelected(id)}>
                  <span className="role-dot" style={{ '--role': r.color } as CSSProperties} aria-hidden />
                  <span>{r.name}</span>
                </button>
                <span className="role-move">
                  <button type="button" className="icon-btn icon-btn-sm" aria-label={t('ch.moveUp')} disabled={i === 0} onClick={() => move(id, 1)}>
                    <ChevronUp size={14} />
                  </button>
                  <button type="button" className="icon-btn icon-btn-sm" aria-label={t('ch.moveDown')} disabled={i === ordered.length - 1} onClick={() => move(id, -1)}>
                    <ChevronDown size={14} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
        {role && selected ? (
          <div className="role-editor stack">
            <Field label={t('ss.roleName')} value={role.name} onChange={(e) => update({ name: e.target.value.slice(0, 50) })} />
            <div className="field">
              <span className="field-label">{t('ss.roleColor')}</span>
              <div className="swatches" role="radiogroup" aria-label={t('ss.roleColor')}>
                {ROLE_COLORS.map((c) => (
                  <button key={c} type="button" role="radio" aria-checked={role.color === c} aria-label={c} className={role.color === c ? 'swatch is-on' : 'swatch'} style={{ '--c': c } as CSSProperties} onClick={() => update({ color: c })} />
                ))}
                <label className="swatch swatch-custom" style={{ '--c': role.color } as CSSProperties}>
                  <input type="color" value={role.color || '#9aa7b2'} onChange={(e) => update({ color: e.target.value })} aria-label={t('ss.roleColor')} />
                </label>
              </div>
            </div>
            <div className="settings-switches">
              <Switch checked={role.hoist} onChange={(v) => update({ hoist: v })} label={t('ss.roleHoist')} sub={t('ss.roleHoistSub')} />
            </div>
            <h3 className="settings-sub">{t('ss.perms')}</h3>
            <div className="settings-switches">
              {PERMS.map((p) => (
                <Switch
                  key={p}
                  checked={role.perms.includes(p)}
                  onChange={(v) => update({ perms: v ? [...role.perms, p] : role.perms.filter((x) => x !== p) })}
                  label={t(PERM_LABEL[p][0])}
                  sub={t(PERM_LABEL[p][1])}
                />
              ))}
            </div>
            <div>
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  const next = { ...roles };
                  delete next[selected];
                  setRoles(next);
                  setSelected(Object.keys(next)[0] ?? null);
                }}
              >
                {t('ss.deleteRole')}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
      <SaveBar
        show={dirty}
        busy={busy}
        onReset={() => setRoles(server.roles)}
        onSave={async () => {
          setBusy(true);
          try {
            await saveRoles(server.id, roles);
            toast(t('c.saved'), 'success');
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

function Members({ server }: { server: Server }) {
  const t = useT();
  const members = useMembers(server.id) ?? [];
  const users = useUsers(members.map((m) => m.uid));
  const myMember = useMember(server.id, myUid());
  const [q, setQ] = useState('');
  const list = useMemo(
    () =>
      members
        .map((m) => ({ m, u: users[`users/${m.uid}`] }))
        .filter(({ m, u }) => !q || displayNameIn(u, m).toLowerCase().includes(q.toLowerCase()) || u?.username.includes(q.toLowerCase()))
        .sort((a, b) => a.m.joinedAt - b.m.joinedAt),
    [members, users, q],
  );
  const isOwner = server.ownerId === myUid();
  return (
    <section>
      <h2 className="settings-title">
        {t('ss.members')} <span className="muted">— {members.length}</span>
      </h2>
      <label className="search-field">
        <Search size={16} aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('ss.searchMembers')} aria-label={t('ss.searchMembers')} />
      </label>
      <ul className="member-table">
        {list.map(({ m, u }) => (
          <li key={m.uid} className="member-table-row">
            <Avatar user={u} size={36} fallbackId={m.uid} />
            <span className="member-table-name">
              <strong style={roleColor(server, m) ? { color: roleColor(server, m) } : undefined}>
                {displayNameIn(u, m)}
                {server.ownerId === m.uid ? <Crown size={13} className="owner-crown" aria-label={t('ss.owner')} /> : null}
              </strong>
              <span dir="ltr">{u?.username}</span>
            </span>
            <span className="member-table-roles">
              {m.roles
                .map((r) => server.roles[r])
                .filter(Boolean)
                .map((r, i) => (
                  <span key={i} className="role-pill" style={{ '--role': r!.color } as CSSProperties}>
                    <span className="role-pill-dot" aria-hidden />
                    {r!.name}
                  </span>
                ))}
            </span>
            <span className="member-table-date">{m.joinedAt ? formatDate(m.joinedAt) : ''}</span>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('c.more')}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                const extra =
                  isOwner && m.uid !== myUid()
                    ? [
                        {
                          label: t('ss.transfer'),
                          danger: true,
                          onSelect: async () => {
                            if (await confirmDialog({ title: t('ss.transfer'), body: t('ss.transferConfirm', { name: displayNameIn(u, m) }), danger: true, confirmLabel: t('ss.transfer') }))
                              transferOwnership(server.id, m.uid).catch(toastError);
                          },
                        },
                      ]
                    : [];
                memberMenu({ clientX: r.left, clientY: r.bottom, preventDefault: () => {} } as unknown as React.MouseEvent, { server, member: m, user: u, myMember, extra });
              }}
            >
              <MoreVertical size={18} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Bans({ server }: { server: Server }) {
  const t = useT();
  const bans = useBans(server.id, true) ?? [];
  const users = useUsers(bans.map((b) => b.id));
  return (
    <section>
      <h2 className="settings-title">{t('ss.bans')}</h2>
      {bans.length === 0 ? (
        <p className="muted">{t('ss.noBans')}</p>
      ) : (
        <ul className="member-table">
          {bans.map((b) => {
            const u = users[`users/${b.id}`];
            return (
              <li key={b.id} className="member-table-row">
                <Avatar user={u} size={36} fallbackId={b.id} />
                <span className="member-table-name">
                  <strong>{u?.displayName ?? b.id}</strong>
                  <span>{b.reason || '—'}</span>
                </span>
                <span className="member-table-date">{b.at ? formatDate(b.at) : ''}</span>
                <Button size="sm" variant="secondary" onClick={() => unbanMember(server.id, b.id).catch(toastError)}>
                  {t('ss.unban')}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function DeleteServer({ server }: { server: Server }) {
  const t = useT();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <section>
      <h2 className="settings-title">{t('ss.delete')}</h2>
      <p className="muted">{t('ss.deleteSub')}</p>
      <div className="stack narrow">
        <Field label={t('ss.deleteConfirm')} value={name} onChange={(e) => setName(e.target.value)} placeholder={server.name} />
        <div>
          <Button
            variant="danger"
            disabled={name !== server.name}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await deleteServer(server.id);
                closeOverlay();
                navigate('/channels/@me');
              } catch (e) {
                toastError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('ss.delete')}
          </Button>
        </div>
      </div>
    </section>
  );
}


function AuditLog({ server, channels }: { server: Server; channels: Channel[] }) {
  const t = useT();
  const [rows, setRows] = useState<Awaited<ReturnType<typeof loadAudit>> | null>(null);
  useEffect(() => {
    loadAudit(server.id).then(setRows, (e) => {
      toastError(e);
      setRows([]);
    });
  }, [server.id]);
  const users = useUsers([...new Set((rows ?? []).map((r) => r.by))]);
  return (
    <section>
      <h2 className="settings-title">{t('audit.title')}</h2>
      <p className="focus-lead">{t('audit.sub')}</p>
      {rows === null ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <p className="muted">{t('audit.empty')}</p>
      ) : (
        <ul className="audit-list">
          {rows.map((r) => {
            const note = parseModNote(r.detail);
            const by = users[`users/${r.by}`];
            const room = r.room ? channels.find((c) => c.id === r.room) : null;
            return (
              <li key={r.id} className="audit-row">
                <Avatar user={by} size={32} />
                <div>
                  <p>
                    <strong>{by?.displayName ?? '…'}</strong> {note ? describeMod(note, () => '…') : r.action}
                  </p>
                  <span>
                    {formatFull(r.at)}
                    {room ? ` · ${t('audit.in', { name: room.name })}` : ''}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
