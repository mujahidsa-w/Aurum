import { GiftPickerHost, GiftShowHost } from '../components/Gifts';
import { BookOpen, Check, ChevronRight, Gamepad2, Globe, Hash, Heart, Lock, Megaphone, MessagesSquare, Palette, Search, Share2, Sparkles, Volume2 } from 'lucide-react';
import { CategorySettings, RoomSettings, TimeoutModal } from './RoomSettings';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Avatar, GroupAvatar, ImagePick, ServerIcon } from '../components/Avatar';
import { Button, confirmDialog, copyText, Field, Modal, TextArea, toast, toastError } from '../components/ui';
import {
  addToGroup,
  avatarFromFile,
  createChannel,
  createGroupDm,
  createServer,
  deleteChannel,
  forwardMessage,
  reportMessage,
  getOrCreateInvite,
  joinServer,
  openDm,
  resolveInvite,
  sendMessage,
  setNick,
  slugChannel,
  typingSlug,
  updateChannel,
  updateProfile,
  updateServer,
} from '../data/api';
import { useChannels, useDm, useDms, useMember, useMyServerIds, useRelationships, useServer, useUsers, useVisibleChannels } from '../data/hooks';
import { useLiveDocs } from '../data/live';
import { toChannel, toServer } from '../data/models';
import { myUid, useMe } from '../data/session';
import { dmTarget, type ChannelType, type ChatTarget, type Message } from '../data/types';
import { randomId } from '../lib/ids';
import { publicOrigin } from '../lib/native';
import { useT, type Key } from '../lib/i18n';
import { navigate } from '../lib/router';
import { ProfileModal, BanHost, ProfileSheetHost } from './Profile';
import { ServerSettings } from './ServerSettings';
import { orderChannels } from './Sidebars';
import { closeOverlay, overlay$ } from './state';
import { UserSettings } from './UserSettings';
import { RemoteHost } from './RemoteControl';

export function Overlays() {
  const o = overlay$.use();
  return (
    <>
      <RemoteHost />
      {o?.kind === 'createServer' ? <CreateServer /> : null}
      {o?.kind === 'joinServer' ? <JoinServer code={o.code} /> : null}
      {o?.kind === 'invite' ? <InviteModal serverId={o.serverId} /> : null}
      {o?.kind === 'channel' ? <ChannelModal serverId={o.serverId} channelId={o.channelId} categoryId={o.categoryId ?? null} /> : null}
      {o?.kind === 'category' ? <CategoryModal serverId={o.serverId} categoryId={o.categoryId} /> : null}
      {o?.kind === 'roomSettings' ? <RoomSettings serverId={o.serverId} channelId={o.channelId} tab={o.tab} /> : null}
      {o?.kind === 'categorySettings' ? <CategorySettings serverId={o.serverId} categoryId={o.categoryId} /> : null}
      {o?.kind === 'timeout' ? <TimeoutModal serverId={o.serverId} uid={o.uid} name={o.name} /> : null}
      {o?.kind === 'newDm' ? <NewDm addTo={o.addTo} /> : null}
      {o?.kind === 'nickname' ? <NicknameModal serverId={o.serverId} /> : null}
      {o?.kind === 'profile' ? <ProfileModal userId={o.userId} serverId={o.serverId} onClose={closeOverlay} /> : null}
      {o?.kind === 'customStatus' ? <CustomStatus /> : null}
      {o?.kind === 'switcher' ? <QuickSwitcher /> : null}
      {o?.kind === 'userSettings' ? <UserSettings tab={o.tab} /> : null}
      {o?.kind === 'serverSettings' ? <ServerSettings serverId={o.serverId} tab={o.tab} /> : null}
      {o?.kind === 'forward' ? <ForwardModal msg={o.msg} from={o.from} /> : null}
      {o?.kind === 'report' ? <ReportModal target={o.target} msg={o.msg} snippet={o.snippet} /> : null}
      <BanHost />
      <ProfileSheetHost />
      <GiftPickerHost />
      <GiftShowHost />
    </>
  );
}

// ---------- Create server ----------
type Template = 'gaming' | 'friends' | 'study' | 'club' | 'creators' | 'blank';

/** Create-a-space journey: pick a kind, name it, choose who can find it, then share it. */
function CreateServer() {
  const t = useT();
  const me = useMe();
  const [step, setStep] = useState<'type' | 'details' | 'ready'>('type');
  const [template, setTemplate] = useState<Template>('blank');
  const [name, setName] = useState(t('sv.namePlaceholder', { name: me?.displayName ?? '' }));
  const [icon, setIcon] = useState<string | null>(null);
  const [about, setAbout] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<{ sid: string; first: string; link: string } | null>(null);
  const kinds: { id: Template; label: string; sub: string; Icon: typeof Hash }[] = [
    { id: 'gaming', label: t('sv.template.gaming'), sub: t('sv.kind.gaming'), Icon: Gamepad2 },
    { id: 'creators', label: t('sv.template.creators'), sub: t('sv.kind.creators'), Icon: Palette },
    { id: 'friends', label: t('sv.template.friends'), sub: t('sv.kind.friends'), Icon: Heart },
    { id: 'study', label: t('sv.template.study'), sub: t('sv.kind.study'), Icon: BookOpen },
    { id: 'club', label: t('sv.template.club'), sub: t('sv.kind.club'), Icon: Globe },
  ];
  const dots = (n: number) => (
    <div className="cs-dots" aria-label={t('sv.stepOf', { n, total: 3 })}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={i <= n ? 'is-on' : ''} />
      ))}
    </div>
  );
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const { sid, firstChannel } = await createServer(name, icon, template);
      if (about.trim() || open) await updateServer(sid, { description: about.trim().slice(0, 300), public: open }).catch(() => {});
      if (template === 'blank') {
        closeOverlay();
        navigate(firstChannel ? `/channels/${sid}/${firstChannel}` : `/channels/${sid}`);
        return;
      }
      const code = await getOrCreateInvite(sid).catch(() => '');
      setMade({ sid, first: firstChannel, link: code ? `${publicOrigin()}/invite/${code}` : '' });
      setStep('ready');
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };
  if (step === 'ready' && made) {
    const go = () => {
      closeOverlay();
      navigate(made.first ? `/channels/${made.sid}/${made.first}` : `/channels/${made.sid}`);
    };
    return (
      <Modal open onClose={go} title={t('sv.readyTitle')} size="sm">
        <div className="cs-ready">
          {dots(3)}
          <div className="cs-ready-icon">
            <ServerIcon name={name} icon={icon} id={made.sid} size={88} />
            <span className="cs-ready-check" aria-hidden><Check size={18} /></span>
          </div>
          <h3 dir="auto">{name.trim()}</h3>
          <p>{open ? t('sv.readyPublic') : t('sv.readyPrivate')}</p>
          <Button block onClick={go}>{t('sv.goToSpace')}</Button>
          <Button
            block
            variant="secondary"
            disabled={!made.link}
            onClick={async () => {
              const nav = navigator as Navigator & { share?: (d: { title: string; url: string }) => Promise<void> };
              if (nav.share) {
                try {
                  await nav.share({ title: name.trim(), url: made.link });
                  return;
                } catch {
                  /* cancelled: fall back to copying */
                }
              }
              await copyText(made.link);
              toast(t('sv.linkCopied'));
            }}
          >
            <Share2 size={16} /> {t('sv.shareInvite')}
          </Button>
        </div>
      </Modal>
    );
  }
  if (step === 'type') {
    return (
      <Modal open onClose={closeOverlay} title={t('sv.create')} sub={t('sv.kindTitle')} size="sm">
        {dots(1)}
        <div className="cs-kinds">
          {kinds.map(({ id, label, sub, Icon }) => (
            <button key={id} type="button" className="option-row cs-kind" onClick={() => { setTemplate(id); setStep('details'); }}>
              <span className="option-icon"><Icon size={22} /></span>
              <span className="option-label">
                {label}
                <small>{sub}</small>
              </span>
              <ChevronRight size={18} className="flip-rtl" aria-hidden />
            </button>
          ))}
        </div>
        <button type="button" className="option-row" onClick={() => { setTemplate('blank'); setStep('details'); }}>
          <span className="option-icon"><Sparkles size={22} /></span>
          <span className="option-label">{t('sv.template.blank')}</span>
          <ChevronRight size={18} className="flip-rtl" aria-hidden />
        </button>
        <div className="modal-alt">
          <p>{t('sv.haveInvite')}</p>
          <Button variant="secondary" block onClick={() => overlay$.set({ kind: 'joinServer' })}>
            {t('sv.join')}
          </Button>
        </div>
      </Modal>
    );
  }
  return (
    <Modal
      open
      onClose={closeOverlay}
      title={t('sv.create')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={() => setStep('type')}>{t('c.back')}</Button>
          <Button type="submit" form="create-server" loading={busy} disabled={!name.trim()}>{t('c.create')}</Button>
        </>
      }
    >
      <form id="create-server" onSubmit={submit} className="stack">
        {dots(2)}
        <div className="center">
          <ImagePick value={icon} shape="circle" size={88} label={t('sv.icon')} onPick={async (f) => setIcon(await avatarFromFile(f))} onClear={() => setIcon(null)} />
        </div>
        <Field label={t('sv.name')} value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoFocus />
        <TextArea label={t('sv.about')} value={about} onChange={(e) => setAbout(e.target.value)} maxLength={300} rows={3} placeholder={t('sv.aboutPh')} />
        <div className="cs-privacy" role="radiogroup" aria-label={t('sv.privacy')}>
          <button type="button" role="radio" aria-checked={!open} className={!open ? 'is-on' : ''} onClick={() => setOpen(false)}>
            <Lock size={18} />
            <strong>{t('sv.private')}</strong>
            <small>{t('sv.privateSub')}</small>
          </button>
          <button type="button" role="radio" aria-checked={open} className={open ? 'is-on' : ''} onClick={() => setOpen(true)}>
            <Globe size={18} />
            <strong>{t('sv.public')}</strong>
            <small>{t('sv.publicSub')}</small>
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Join server ----------
function JoinServer({ code: initial }: { code?: string }) {
  const t = useT();
  const [value, setValue] = useState(initial ?? '');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mine = useMyServerIds() ?? [];
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const code = value.trim().split('/').filter(Boolean).pop() ?? '';
    if (!/^[A-Za-z0-9]{6,16}$/.test(code)) return setErr(t('inv.invalid'));
    setBusy(true);
    setErr(null);
    try {
      const inv = await resolveInvite(code);
      if (!inv) return setErr(t('inv.invalid'));
      if (!mine.includes(inv.server.id)) await joinServer(inv.server.id, code);
      closeOverlay();
      navigate(`/channels/${inv.server.id}/home`);
    } catch (e2) {
      const c = (e2 as { code?: string }).code ?? '';
      setErr(c.includes('permission') ? t('inv.banned') : t('c.error'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={closeOverlay}
      title={t('sv.join')}
      sub={t('sv.joinSub')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={() => overlay$.set({ kind: 'createServer' })}>{t('c.back')}</Button>
          <Button type="submit" form="join-server" loading={busy} disabled={!value.trim()}>{t('sv.joinBtn')}</Button>
        </>
      }
    >
      <form id="join-server" onSubmit={submit}>
        <Field label={t('sv.inviteLabel')} value={value} onChange={(e) => setValue(e.target.value)} placeholder={t('sv.invitePlaceholder')} error={err} autoFocus dir="ltr" />
      </form>
    </Modal>
  );
}

// ---------- Invite ----------
function InviteModal({ serverId }: { serverId: string }) {
  const t = useT();
  const server = useServer(serverId);
  const [code, setCode] = useState<string | null>(null);
  const rels = useRelationships() ?? [];
  const friends = rels.filter((r) => r.type === 'friend').map((r) => r.id);
  const users = useUsers(friends);
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [q, setQ] = useState('');
  useEffect(() => {
    getOrCreateInvite(serverId).then(setCode).catch(toastError);
  }, [serverId]);
  const link = code ? `${publicOrigin()}/invite/${code}` : '';
  const list = friends.map((id) => users[`users/${id}`]).filter((u) => u && (!q || u.displayName.toLowerCase().includes(q.toLowerCase()) || u.username.includes(q.toLowerCase())));
  return (
    <Modal open onClose={closeOverlay} title={t('sv.inviteTitle', { name: server?.name ?? '' })} size="sm">
      {friends.length ? (
        <>
          <label className="search-field">
            <Search size={16} aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('fr.searchPlaceholder')} aria-label={t('fr.searchPlaceholder')} />
          </label>
          <ul className="invite-friends">
            {list.map((u) =>
              u ? (
                <li key={u.id}>
                  <Avatar user={u} size={32} />
                  <span className="invite-name">{u.displayName}</span>
                  <Button
                    size="sm"
                    variant={sent.has(u.id) ? 'ghost' : 'secondary'}
                    disabled={!link || sent.has(u.id)}
                    onClick={async () => {
                      try {
                        const dm = await openDm(u.id);
                        await sendMessage(dmTarget(dm), { content: link });
                        setSent((s) => new Set(s).add(u.id));
                      } catch (e) {
                        toastError(e);
                      }
                    }}
                  >
                    {sent.has(u.id) ? t('sv.inviteSentTo') : t('sv.inviteSend')}
                  </Button>
                </li>
              ) : null,
            )}
          </ul>
        </>
      ) : null}
      <div className="invite-link">
        <p className="field-label">{t('sv.inviteShare')}</p>
        <div className="copy-row">
          <input className="input" readOnly value={link} aria-label={t('sv.inviteLabel')} dir="ltr" onFocus={(e) => e.target.select()} />
          <Button onClick={() => copyText(link)} disabled={!link}>
            {t('c.copy')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ---------- Channel ----------
function ChannelModal({ serverId, channelId, categoryId }: { serverId: string; channelId?: string; categoryId: string | null }) {
  const t = useT();
  const server = useServer(serverId);
  const channels = useChannels(serverId);
  const existing = channels?.find((c) => c.id === channelId);
  const [type, setType] = useState<ChannelType>('text');
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const [tags, setTags] = useState('');
  const [cat, setCat] = useState<string | null>(categoryId);
  const [busy, setBusy] = useState(false);
  const loaded = useRef(false);
  useEffect(() => {
    if (existing && !loaded.current) {
      loaded.current = true;
      setType(existing.type);
      setName(existing.name);
      setTopic(existing.topic);
      setTags(existing.tags.join(', '));
      setCat(existing.categoryId);
    }
  }, [existing]);
  const finalName = name.replace(/-+$/, '');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!finalName) return;
    const name = slugChannel(finalName);
    setBusy(true);
    try {
      const tagList = type === 'forum' ? [...new Set(tags.split(/[,،]/).map((x) => x.trim().slice(0, 24)).filter(Boolean))].slice(0, 20) : [];
      if (existing) await updateChannel(serverId, existing.id, { name, topic, type, categoryId: cat, ...(type === 'forum' ? { tags: tagList } : {}) });
      else {
        const ordered = orderChannels(channels ?? [], server?.categories ?? []);
        const id = await createChannel(serverId, { name, type, topic, categoryId: cat, position: (ordered[ordered.length - 1]?.position ?? 0) + 1, tags: tagList });
        navigate(`/channels/${serverId}/${id}`);
      }
      closeOverlay();
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };
  const types: { id: ChannelType; label: string; sub: string; Icon: typeof Hash }[] = [
    { id: 'text', label: t('ch.text'), sub: t('ch.textSub'), Icon: Hash },
    { id: 'announcement', label: t('ch.announcement'), sub: t('ch.announcementSub'), Icon: Megaphone },
    { id: 'voice', label: t('ch.voice'), sub: t('ch.voiceSub'), Icon: Volume2 },
    { id: 'forum', label: t('ch.forum'), sub: t('ch.forumSub'), Icon: MessagesSquare },
  ];
  return (
    <Modal
      open
      onClose={closeOverlay}
      title={existing ? t('ch.edit') : t('sv.createChannel')}
      size="sm"
      footer={
        <>
          {existing ? (
            <Button
              variant="danger"
              className="push-start"
              onClick={async () => {
                if (await confirmDialog({ title: t('ch.delete'), body: t('ch.deleteConfirm', { name: existing.name }), danger: true, confirmLabel: t('c.delete') })) {
                  try {
                    closeOverlay();
                    await deleteChannel(serverId, existing.id);
                  } catch (err) {
                    toastError(err);
                  }
                }
              }}
            >
              {t('c.delete')}
            </Button>
          ) : null}
          <Button variant="ghost" onClick={closeOverlay}>{t('c.cancel')}</Button>
          <Button type="submit" form="channel-form" loading={busy} disabled={!finalName}>
            {existing ? t('c.save') : t('c.create')}
          </Button>
        </>
      }
    >
      <form id="channel-form" onSubmit={submit} className="stack">
        <fieldset className="radio-cards">
          <legend className="field-label">{t('ch.type')}</legend>
          {types.map(({ id, label, sub, Icon }) => (
            <label key={id} className={type === id ? 'radio-card is-on' : 'radio-card'}>
              <input type="radio" name="ctype" value={id} checked={type === id} onChange={() => setType(id)} />
              <Icon size={20} aria-hidden />
              <span>
                <strong>{label}</strong>
                <small>{sub}</small>
              </span>
            </label>
          ))}
        </fieldset>
        <Field label={t('ch.name')} value={name} onChange={(e) => setName(typingSlug(e.target.value))} placeholder={t('ch.namePlaceholder')} lead={type === 'announcement' ? <Megaphone size={16} /> : type === 'voice' ? <Volume2 size={16} /> : <Hash size={16} />} maxLength={100} autoFocus />
        <TextArea label={t('ch.topic')} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={t('ch.topicPlaceholder')} maxLength={1024} rows={2} />
        {type === 'forum' ? <Field label={t('ch.tags')} hint={t('ch.tagsHint')} value={tags} onChange={(e) => setTags(e.target.value)} placeholder={t('ch.tagsPlaceholder')} maxLength={400} /> : null}
        {server && server.categories.length ? (
          <div className="field">
            <label className="field-label" htmlFor="ch-cat">{t('ch.category')}</label>
            <select id="ch-cat" className="input" value={cat ?? ''} onChange={(e) => setCat(e.target.value || null)}>
              <option value="">{t('ch.noCategory')}</option>
              {server.categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        ) : null}
      </form>
    </Modal>
  );
}

function CategoryModal({ serverId, categoryId }: { serverId: string; categoryId?: string }) {
  const t = useT();
  const server = useServer(serverId);
  const existing = server?.categories.find((c) => c.id === categoryId);
  const [name, setName] = useState(existing?.name ?? '');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (existing) setName(existing.name);
  }, [existing?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal
      open
      onClose={closeOverlay}
      title={existing ? t('ch.editCategory') : t('sv.createCategory')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={closeOverlay}>{t('c.cancel')}</Button>
          <Button type="submit" form="cat-form" loading={busy} disabled={!name.trim()}>{existing ? t('c.save') : t('c.create')}</Button>
        </>
      }
    >
      <form
        id="cat-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!server || !name.trim()) return;
          setBusy(true);
          try {
            const cats = existing ? server.categories.map((c) => (c.id === existing.id ? { ...c, name: name.trim() } : c)) : [...server.categories, { id: randomId(8), name: name.trim() }];
            await updateServer(serverId, { categories: cats });
            closeOverlay();
          } catch (err) {
            toastError(err);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label={t('ch.categoryName')} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('ch.categoryPlaceholder')} maxLength={100} autoFocus />
      </form>
    </Modal>
  );
}

// ---------- New DM / group ----------
function NewDm({ addTo }: { addTo?: string }) {
  const t = useT();
  const rels = useRelationships() ?? [];
  const group = useDm(addTo ?? null);
  const friends = rels.filter((r) => r.type === 'friend' && !group?.members.includes(r.id)).map((r) => r.id);
  const users = useUsers(friends);
  const [picked, setPicked] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const max = addTo ? 10 - (group?.members.length ?? 1) : 9;
  const list = friends.map((id) => users[`users/${id}`]).filter((u) => u && (!q || u.displayName.toLowerCase().includes(q.toLowerCase()) || u.username.includes(q.toLowerCase())));
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < max ? [...p, id] : p));
  return (
    <Modal
      open
      onClose={closeOverlay}
      title={t('dm.newGroup')}
      sub={t('dm.newGroupSub')}
      size="sm"
      footer={
        <Button
          block
          loading={busy}
          disabled={!picked.length}
          onClick={async () => {
            setBusy(true);
            try {
              if (addTo) {
                await addToGroup(addTo, picked);
                closeOverlay();
              } else {
                const id = await createGroupDm(picked);
                closeOverlay();
                navigate(`/channels/@me/${id}`);
              }
            } catch (e) {
              toastError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          {t('dm.create')}
        </Button>
      }
    >
      {friends.length === 0 ? (
        <p className="muted">{t('dm.noFriends')}</p>
      ) : (
        <>
          <label className="search-field">
            <Search size={16} aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('fr.searchPlaceholder')} aria-label={t('fr.searchPlaceholder')} autoFocus />
          </label>
          <ul className="pick-list" role="listbox" aria-multiselectable>
            {list.map((u) =>
              u ? (
                <li key={u.id}>
                  <button type="button" role="option" aria-selected={picked.includes(u.id)} className={picked.includes(u.id) ? 'pick-row is-on' : 'pick-row'} onClick={() => toggle(u.id)}>
                    <Avatar user={u} size={32} status />
                    <span className="pick-text">
                      <strong>{u.displayName}</strong>
                      <span>{u.username}</span>
                    </span>
                    <span className="pick-box" aria-hidden>{picked.includes(u.id) ? <Check size={14} /> : null}</span>
                  </button>
                </li>
              ) : null,
            )}
          </ul>
        </>
      )}
    </Modal>
  );
}

function NicknameModal({ serverId }: { serverId: string }) {
  const t = useT();
  const member = useMember(serverId, myUid());
  const me = useMe();
  const [nick, setNickValue] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (member) setNickValue(member.nick);
  }, [member?.nick]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal
      open
      onClose={closeOverlay}
      title={t('sv.nickname')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={() => setNickValue('')}>{t('c.reset')}</Button>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await setNick(serverId, nick);
                closeOverlay();
              } catch (e) {
                toastError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('c.save')}
          </Button>
        </>
      }
    >
      <Field label={t('auth.displayName')} value={nick} onChange={(e) => setNickValue(e.target.value)} placeholder={me?.displayName} maxLength={32} autoFocus />
    </Modal>
  );
}

function CustomStatus() {
  const t = useT();
  const me = useMe();
  const [text, setText] = useState(me?.customStatus ?? '');
  const [busy, setBusy] = useState(false);
  const save = async (value: string) => {
    setBusy(true);
    try {
      await updateProfile({ customStatus: value.trim().slice(0, 128) });
      closeOverlay();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={closeOverlay}
      title={t('status.custom')}
      size="sm"
      footer={
        <>
          {me?.customStatus ? <Button variant="ghost" className="push-start" onClick={() => save('')}>{t('status.clear')}</Button> : null}
          <Button variant="ghost" onClick={closeOverlay}>{t('c.cancel')}</Button>
          <Button loading={busy} onClick={() => save(text)}>{t('c.save')}</Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); save(text); }}>
        <Field label={t('status.custom')} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('status.customPlaceholder')} maxLength={128} autoFocus />
      </form>
    </Modal>
  );
}

// ---------- Quick switcher ----------
interface SwitchItem {
  key: string;
  label: string;
  sub?: string;
  icon: React.ReactNode;
  go: () => void;
}

function QuickSwitcher() {
  const t = useT();
  const me = myUid();
  const [q, setQ] = useState('');
  const [index, setIndex] = useState(0);
  const serverIds = useMyServerIds() ?? [];
  const dms = useDms() ?? [];
  const rels = useRelationships() ?? [];
  const friendIds = rels.filter((r) => r.type === 'friend').map((r) => r.id);
  const dmOthers = dms.flatMap((d) => d.members.filter((m) => m !== me));
  const users = useUsers([...new Set([...friendIds, ...dmOthers])]);
  const servers = useServers(serverIds);
  const items = useMemo(() => {
    const out: SwitchItem[] = [];
    for (const s of servers) {
      out.push({ key: `s${s.server.id}`, label: s.server.name, icon: <ServerIcon name={s.server.name} icon={s.server.icon} id={s.server.id} size={24} />, go: () => navigate(`/channels/${s.server.id}`) });
      for (const c of s.channels) out.push({ key: `c${c.id}`, label: c.name, sub: s.server.name, icon: c.type === 'announcement' ? <Megaphone size={18} /> : c.type === 'voice' ? <Volume2 size={18} /> : <Hash size={18} />, go: () => navigate(`/channels/${s.server.id}/${c.id}`) });
    }
    for (const d of dms) {
      const others = d.members.filter((m) => m !== me);
      if (d.type === 'dm') {
        const u = users[`users/${others[0]}`];
        if (u) out.push({ key: `d${d.id}`, label: u.displayName, sub: u.username, icon: <Avatar user={u} size={24} status />, go: () => navigate(`/channels/@me/${d.id}`) });
      } else {
        const label = d.name || others.map((o) => users[`users/${o}`]?.displayName).filter(Boolean).join(', ');
        out.push({ key: `g${d.id}`, label, sub: t('dm.members', { n: d.members.length }), icon: <GroupAvatar ids={d.members} icon={d.icon} name={label} size={24} />, go: () => navigate(`/channels/@me/${d.id}`) });
      }
    }
    const dmWith = new Set(dms.filter((d) => d.type === 'dm').flatMap((d) => d.members));
    for (const f of friendIds) {
      if (dmWith.has(f)) continue;
      const u = users[`users/${f}`];
      if (u) out.push({ key: `f${f}`, label: u.displayName, sub: u.username, icon: <Avatar user={u} size={24} status />, go: async () => navigate(`/channels/@me/${await openDm(f)}`) });
    }
    return out;
  }, [servers, dms, users, friendIds, me, t]);
  const s = q.trim().toLowerCase().replace(/^[#@*]/, '');
  const filtered = (s ? items.filter((i) => i.label.toLowerCase().includes(s) || i.sub?.toLowerCase().includes(s)) : items.filter((i) => !i.key.startsWith('c'))).slice(0, 12);
  useEffect(() => setIndex(0), [q]);
  const go = (i: SwitchItem | undefined) => {
    if (!i) return;
    closeOverlay();
    Promise.resolve(i.go()).catch(toastError);
  };
  return (
    <Modal open onClose={closeOverlay} bare size="sm" className="switcher">
      <div className="switcher-inner">
        <input
          className="switcher-input"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('qs.placeholder')}
          aria-label={t('qs.placeholder')}
          data-autofocus
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setIndex((i) => Math.min(i + 1, filtered.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setIndex((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              go(filtered[index]);
            }
          }}
        />
        {filtered.length ? (
          <ul className="switcher-list" role="listbox">
            {filtered.map((i, n) => (
              <li key={i.key}>
                <button type="button" role="option" aria-selected={n === index} className={n === index ? 'switcher-item is-active' : 'switcher-item'} onMouseEnter={() => setIndex(n)} onClick={() => go(i)}>
                  <span className="switcher-icon">{i.icon}</span>
                  <span className="switcher-label">{i.label}</span>
                  {i.sub ? <span className="switcher-sub">{i.sub}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="switcher-empty">{q ? t('qs.empty') : t('qs.tip')}</p>
        )}
      </div>
    </Modal>
  );
}

function useServers(ids: string[]) {
  const docs = useLiveDocs(ids.map((id) => `servers/${id}`), toServer);
  // Only rooms you can see.
  const chans = useVisibleChannels(ids);
  return ids
    .map((id) => {
      const server = docs[`servers/${id}`];
      return server ? { server, channels: orderChannels(chans[`channels:${id}`] ?? [], server.categories) } : null;
    })
    .filter(Boolean) as { server: NonNullable<ReturnType<typeof toServer>>; channels: ReturnType<typeof toChannel>[] }[];
}


// ---------- Forward ----------
function ForwardModal({ msg, from }: { msg: Message; from: string }) {
  const t = useT();
  const me = myUid();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const serverIds = useMyServerIds() ?? [];
  const servers = useServers(serverIds);
  const dms = useDms() ?? [];
  const users = useUsers([...new Set(dms.flatMap((d) => d.members.filter((m) => m !== me)))]);
  const items = useMemo(() => {
    const out: { key: string; label: string; sub?: string; icon: React.ReactNode; target: ChatTarget }[] = [];
    for (const d of dms) {
      const others = d.members.filter((m) => m !== me);
      const label = d.type === 'dm' ? users[`users/${others[0]}`]?.displayName ?? '…' : d.name || others.map((o) => users[`users/${o}`]?.displayName).filter(Boolean).join(', ');
      out.push({
        key: d.id,
        label,
        icon: d.type === 'dm' ? <Avatar user={users[`users/${others[0]}`]} size={28} /> : <GroupAvatar ids={d.members} icon={d.icon} name={label} size={28} />,
        target: dmTarget(d.id),
      });
    }
    for (const sv of servers)
      for (const c of sv.channels)
        if (c.type === 'text')
          out.push({ key: c.id, label: c.name, sub: sv.server.name, icon: <Hash size={20} />, target: { kind: 'channel', serverId: sv.server.id, channelId: c.id, basePath: `servers/${sv.server.id}/channels/${c.id}` } });
    return out;
  }, [dms, servers, users, me]);
  const s = q.trim().toLowerCase();
  const list = (s ? items.filter((i) => i.label.toLowerCase().includes(s) || i.sub?.toLowerCase().includes(s)) : items).slice(0, 40);
  return (
    <Modal open onClose={closeOverlay} title={t('msg.forwardTitle')} size="sm">
      <label className="search-field">
        <Search size={16} aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('msg.forwardSearch')} aria-label={t('msg.forwardSearch')} autoFocus />
      </label>
      <ul className="pick-list">
        {list.map((i) => (
          <li key={i.key}>
            <div className="pick-row">
              <span className="switcher-icon">{i.icon}</span>
              <span className="pick-text">
                <strong>{i.label}</strong>
                {i.sub ? <span>{i.sub}</span> : null}
              </span>
              <Button
                size="sm"
                variant="secondary"
                loading={busy === i.key}
                onClick={async () => {
                  setBusy(i.key);
                  try {
                    await forwardMessage(i.target, msg, from);
                    toast(t('msg.forwardDone', { name: i.label }), 'success');
                    closeOverlay();
                  } catch (e) {
                    toastError(e);
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                {t('msg.forward')}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

// ---------- Report ----------
function ReportModal({ target, msg, snippet }: { target: ChatTarget; msg: Message; snippet: string }) {
  const t = useT();
  const [reason, setReason] = useState<Key>('msg.reportSpam');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const reasons: Key[] = ['msg.reportSpam', 'msg.reportAbuse', 'msg.reportNsfw', 'msg.reportOther'];
  return (
    <Modal
      open
      onClose={closeOverlay}
      title={t('msg.reportTitle')}
      sub={t('msg.reportSub')}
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
                await reportMessage(target, msg, snippet, `${reason.replace('msg.report', '')}${details ? ': ' + details : ''}`);
                toast(t('msg.reportSent'), 'success');
                closeOverlay();
              } catch (e) {
                toastError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('msg.reportSend')}
          </Button>
        </>
      }
    >
      <blockquote className="report-quote" dir="auto">
        {snippet}
      </blockquote>
      <div className="radio-cards">
        {reasons.map((r) => (
          <button key={r} type="button" role="radio" aria-checked={reason === r} className={reason === r ? 'radio-card is-on' : 'radio-card'} onClick={() => setReason(r)}>
            <span>
              <strong>{t(r)}</strong>
            </span>
          </button>
        ))}
      </div>
      <div style={{ marginTop: 14 }}>
        <TextArea label={t('msg.reportDetails')} value={details} onChange={(e) => setDetails(e.target.value)} maxLength={250} rows={2} />
      </div>
    </Modal>
  );
}
