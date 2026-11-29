import { CornerUpLeft, Download, FileText, MoreHorizontal, Pencil, Pin, Reply, SmilePlus, Trash2 } from 'lucide-react';
import { memo, useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { Avatar } from '../components/Avatar';
import { confirmDialog, copyText, Modal, openMenu, openPopover, closePopover, Tip, toastError, useAutoResize, type MenuItem } from '../components/ui';
import { deleteMessage, editMessage, loadFile, setPinned, toggleReaction } from '../data/api';
import type { Attachment, ChatTarget, Member, Message, UserProfile } from '../data/types';
import { isEmojiOnly, QUICK_REACTIONS, replaceShortcodes } from '../lib/emoji';
import { formatBytes } from '../lib/image';
import { publicOrigin } from '../lib/native';
import { t, useT } from '../lib/i18n';
import { extractImageUrls, renderMarkdown, type MdContext } from '../lib/markdown';
import { formatFull, formatStamp, formatTime } from '../lib/time';
import { EmojiPicker } from './EmojiPicker';
import { ProfileCard } from './Profile';

export interface MsgEnv {
  target: ChatTarget;
  me: string;
  canManage: boolean;
  canPin: boolean;
  md: MdContext;
  userOf: (uid: string) => UserProfile | null | undefined;
  memberOf: (uid: string) => Member | null | undefined;
  nameOf: (uid: string) => string;
  colorOf: (uid: string) => string | undefined;
  onReply: (m: Message) => void;
  onJump: (id: string) => void;
  serverId: string | null;
  resolveOutgoing: (text: string) => { content: string; mentions: string[]; everyone: boolean };
}

function FileImage({ a, onOpen }: { a: Attachment; onOpen: (src: string) => void }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    loadFile(a.id).then((d) => {
      if (!live) return;
      if (d) setSrc(d);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [a.id]);
  const w = a.w ?? 400;
  const h = a.h ?? 300;
  const scale = Math.min(1, 400 / w, 320 / h);
  const style = { width: Math.round(w * scale), aspectRatio: `${w} / ${h}` } as CSSProperties;
  if (failed) return <div className="att-file is-missing">{a.name}</div>;
  return (
    <button type="button" className="att-image" style={style} onClick={() => src && onOpen(src)} aria-label={a.name}>
      {src ? <img src={src} alt={a.name} draggable={false} /> : <span className="att-image-skel" />}
    </button>
  );
}

function FileCard({ a }: { a: Attachment }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="att-file">
      <FileText size={30} aria-hidden className="att-file-icon" />
      <div className="att-file-text">
        <span className="att-file-name" dir="auto">
          {a.name}
        </span>
        <span className="att-file-size">{formatBytes(a.size)}</span>
      </div>
      <Tip label={t('msg.download')}>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('msg.download')}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const data = await loadFile(a.id);
            setBusy(false);
            if (!data) return;
            const link = document.createElement('a');
            link.href = data;
            link.download = a.name;
            link.click();
          }}
        >
          <Download size={18} />
        </button>
      </Tip>
    </div>
  );
}

export function Lightbox({ src, onClose }: { src: string | null; onClose: () => void }) {
  return (
    <Modal open={!!src} onClose={onClose} bare size="full" className="lightbox">
      <button type="button" className="lightbox-bg" onClick={onClose} aria-label={t('c.close')} />
      {src ? <img src={src} alt="" className="lightbox-img" /> : null}
      {src ? (
        <a className="lightbox-open" href={src} download="image.webp">
          {t('msg.download')}
        </a>
      ) : null}
    </Modal>
  );
}

function ReactionChip({ emoji, users, env, msg }: { emoji: string; users: string[]; env: MsgEnv; msg: Message }) {
  const mine = users.includes(env.me);
  const names = users.slice(0, 6).map((u) => (u === env.me ? t('c.you') : env.nameOf(u)));
  const label = `${emoji} ${names.join(', ')}${users.length > 6 ? ` +${users.length - 6}` : ''}`;
  return (
    <Tip label={label}>
      <button
        type="button"
        className={mine ? 'reaction is-mine' : 'reaction'}
        aria-pressed={mine}
        aria-label={label}
        onClick={() => toggleReaction(env.target, msg.id, emoji, !mine).catch(toastError)}
      >
        <span className="reaction-emoji">{emoji}</span>
        <span className="reaction-count">{users.length}</span>
      </button>
    </Tip>
  );
}

function EditBox({ msg, env, onDone }: { msg: Message; env: MsgEnv; onDone: () => void }) {
  const tt = useT();
  const toEditable = (s: string) => s.replace(/<@([A-Za-z0-9]+)>/g, (_, uid) => '@' + (env.userOf(uid)?.username ?? uid));
  const [value, setValue] = useState(() => toEditable(msg.content));
  const ref = useRef<HTMLTextAreaElement>(null);
  useAutoResize(ref, value, 400);
  useEffect(() => {
    const el = ref.current;
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }, []);
  const save = async () => {
    const text = replaceShortcodes(value.trim());
    if (!text && msg.attachments.length === 0) {
      onDone();
      if (await confirmDialog({ title: tt('msg.delete'), body: tt('msg.deleteConfirm'), danger: true, confirmLabel: tt('c.delete') }))
        deleteMessage(env.target, msg.id, msg.attachments, msg.authorId).catch(toastError);
      return;
    }
    const out = env.resolveOutgoing(text);
    onDone();
    if (out.content !== msg.content) editMessage(env.target, msg.id, out.content, out.mentions, out.everyone).catch(toastError);
  };
  return (
    <div className="edit-box">
      <textarea
        ref={ref}
        className="edit-input"
        value={value}
        dir="auto"
        maxLength={4000}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onDone();
          } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            save();
          }
        }}
      />
      <p className="edit-hint">{tt('msg.editHint')}</p>
    </div>
  );
}

function MessageImpl({
  msg,
  grouped,
  env,
  highlight,
  editing,
  setEditing,
  onImage,
}: {
  msg: Message;
  grouped: boolean;
  env: MsgEnv;
  highlight: boolean;
  editing: boolean;
  setEditing: (id: string | null) => void;
  onImage: (src: string) => void;
}) {
  const tt = useT();
  const author = env.userOf(msg.authorId);
  const name = env.nameOf(msg.authorId);
  const color = env.colorOf(msg.authorId);
  const isMe = msg.authorId === env.me;
  const mentioned = msg.mentions.includes(env.me) || msg.mentionsEveryone || (msg.replyTo?.authorId === env.me && !isMe);

  const showProfile = (uid: string, e: MouseEvent<HTMLElement>) => {
    openPopover(e.currentTarget, <ProfileCard userId={uid} serverId={env.serverId} onClose={closePopover} />, 'right');
  };

  const react = (anchor: Element) => {
    openPopover(
      anchor,
      <EmojiPicker
        onPick={(emo) => {
          closePopover();
          const has = (msg.reactions[emo] ?? []).includes(env.me);
          if (!has) toggleReaction(env.target, msg.id, emo, true).catch(toastError);
        }}
      />,
      'left',
    );
  };

  const remove = async (skip: boolean) => {
    if (skip || (await confirmDialog({ title: tt('msg.delete'), body: tt('msg.deleteConfirm'), danger: true, confirmLabel: tt('c.delete') })))
      deleteMessage(env.target, msg.id, msg.attachments, msg.authorId).catch(toastError);
  };

  const menuItems = (): MenuItem[] => {
    const items: MenuItem[] = [];
    items.push({
      label: tt('msg.react'),
      icon: <SmilePlus size={16} />,
      onSelect: () => {
        const el = document.querySelector(`[data-mid="${msg.id}"] .msg-tools`) ?? document.querySelector(`[data-mid="${msg.id}"]`);
        if (el) react(el);
      },
    });
    if (msg.kind === 'default') items.push({ label: tt('msg.reply'), icon: <Reply size={16} />, onSelect: () => env.onReply(msg) });
    if (isMe && msg.kind === 'default') items.push({ label: tt('msg.edit'), icon: <Pencil size={16} />, onSelect: () => setEditing(msg.id) });
    if (env.canPin) items.push({ label: msg.pinned ? tt('msg.unpin') : tt('msg.pin'), icon: <Pin size={16} />, onSelect: () => setPinned(env.target, msg.id, !msg.pinned).catch(toastError) });
    items.push({ separator: true });
    if (msg.content) items.push({ label: tt('msg.copyText'), onSelect: () => copyText(msg.content.replace(/<@([A-Za-z0-9]+)>/g, (_, u) => '@' + env.nameOf(u))) });
    items.push({
      label: tt('msg.copyLink'),
      onSelect: () => copyText(`${publicOrigin()}${env.serverId ? `/channels/${env.serverId}/${env.target.channelId}` : `/channels/@me/${env.target.channelId}`}?m=${msg.id}`),
    });
    items.push({ label: tt('msg.copyId'), onSelect: () => copyText(msg.id) });
    if (isMe || env.canManage) {
      items.push({ separator: true });
      items.push({ label: tt('msg.delete'), icon: <Trash2 size={16} />, danger: true, onSelect: (e) => remove((e as MouseEvent).shiftKey) });
    }
    return items;
  };

  if (msg.kind === 'join') {
    return (
      <div className="msg msg-system" data-mid={msg.id}>
        <span className="msg-system-icon" aria-hidden>
          →
        </span>
        <span className="msg-system-text">
          {tt('msg.joinedServer', { name: '\u0000' })
            .split('\u0000')
            .map((part, i) =>
              i === 0 ? (
                <span key={i}>{part}</span>
              ) : (
                <span key={i}>
                  <button type="button" className="msg-author-inline" onClick={(e) => showProfile(msg.authorId, e)} style={color ? { color } : undefined}>
                    {name}
                  </button>
                  {part}
                </span>
              ),
            )}
        </span>
        <time className="msg-system-time" dateTime={new Date(msg.createdAt).toISOString()} title={formatFull(msg.createdAt)}>
          {formatStamp(msg.createdAt, tt('c.today'), tt('c.yesterday'))}
        </time>
      </div>
    );
  }

  const jumbo = !msg.replyTo && isEmojiOnly(msg.content) && msg.attachments.length === 0;
  const images = msg.attachments.filter((a) => a.mime.startsWith('image/'));
  const files = msg.attachments.filter((a) => !a.mime.startsWith('image/'));
  const linkImages = extractImageUrls(msg.content);
  const reactions = Object.entries(msg.reactions).filter(([, u]) => u.length > 0);

  return (
    <article
      className={['msg', grouped && !msg.replyTo ? 'is-grouped' : 'is-head', mentioned && 'is-mentioned', highlight && 'is-highlight', editing && 'is-editing', msg.pinned && 'is-pinned'].filter(Boolean).join(' ')}
      data-mid={msg.id}
      onContextMenu={(e) => {
        if ((e.target as HTMLElement).closest('a,textarea')) return;
        openMenu(e, menuItems());
      }}
      onDoubleClick={(e) => {
        if (isMe && !editing && !(e.target as HTMLElement).closest('a,button,textarea')) setEditing(msg.id);
      }}
    >
      {msg.replyTo ? (
        <div className="msg-reply">
          <CornerUpLeft size={14} className="msg-reply-icon" aria-hidden />
          <Avatar user={env.userOf(msg.replyTo.authorId)} size={16} />
          <span className="msg-reply-name" style={env.colorOf(msg.replyTo.authorId) ? { color: env.colorOf(msg.replyTo.authorId) } : undefined}>
            {env.nameOf(msg.replyTo.authorId)}
          </span>
          <button type="button" className="msg-reply-text" dir="auto" onClick={() => env.onJump(msg.replyTo!.id)}>
            {msg.replyTo.snippet || tt('msg.deletedReply')}
          </button>
        </div>
      ) : null}
      {grouped && !msg.replyTo ? (
        <time className="msg-side-time" dateTime={new Date(msg.createdAt).toISOString()} title={formatFull(msg.createdAt)}>
          {formatTime(msg.createdAt)}
        </time>
      ) : (
        <button type="button" className="msg-avatar" onClick={(e) => showProfile(msg.authorId, e)} aria-label={name} tabIndex={-1}>
          <Avatar user={author} size={40} fallbackId={msg.authorId} />
        </button>
      )}
      <div className="msg-body">
        {grouped && !msg.replyTo ? null : (
          <header className="msg-head">
            <button type="button" className="msg-author" style={color ? { color } : undefined} onClick={(e) => showProfile(msg.authorId, e)}>
              {name}
            </button>
            <time className="msg-time" dateTime={new Date(msg.createdAt).toISOString()} title={formatFull(msg.createdAt)}>
              {formatStamp(msg.createdAt, tt('c.today'), tt('c.yesterday'))}
            </time>
            {msg.pinned ? <Pin size={12} className="msg-pin" aria-label={tt('msg.pinned')} /> : null}
          </header>
        )}
        {editing ? (
          <EditBox msg={msg} env={env} onDone={() => setEditing(null)} />
        ) : msg.content ? (
          <div className={jumbo ? 'msg-content is-jumbo' : 'msg-content'} dir="auto">
            {renderMarkdown(msg.content, env.md)}
            {msg.editedAt ? (
              <span className="msg-edited" title={formatFull(msg.editedAt)}>
                {' '}
                {tt('msg.edited')}
              </span>
            ) : null}
          </div>
        ) : null}
        {images.length || linkImages.length ? (
          <div className={images.length + linkImages.length > 1 ? 'att-grid is-multi' : 'att-grid'}>
            {images.map((a) => (
              <FileImage key={a.id} a={a} onOpen={onImage} />
            ))}
            {linkImages.map((u) => (
              <button key={u} type="button" className="att-image is-link" onClick={() => onImage(u)}>
                <img src={u} alt="" loading="lazy" referrerPolicy="no-referrer" />
              </button>
            ))}
          </div>
        ) : null}
        {files.map((a) => (
          <FileCard key={a.id} a={a} />
        ))}
        {reactions.length ? (
          <div className="reactions">
            {reactions.map(([emo, users]) => (
              <ReactionChip key={emo} emoji={emo} users={users} env={env} msg={msg} />
            ))}
            <Tip label={tt('msg.react')}>
              <button type="button" className="reaction reaction-add" aria-label={tt('msg.react')} onClick={(e) => react(e.currentTarget)}>
                <SmilePlus size={16} />
              </button>
            </Tip>
          </div>
        ) : null}
      </div>
      {!editing ? (
        <div className="msg-tools" role="toolbar" aria-label={tt('c.more')}>
          {QUICK_REACTIONS.slice(0, 3).map((emo) => (
            <button
              key={emo}
              type="button"
              className="msg-tool msg-tool-emoji"
              aria-label={`${tt('msg.react')} ${emo}`}
              onClick={() => {
                const has = (msg.reactions[emo] ?? []).includes(env.me);
                toggleReaction(env.target, msg.id, emo, !has).catch(toastError);
              }}
            >
              {emo}
            </button>
          ))}
          <Tip label={tt('msg.react')}>
            <button type="button" className="msg-tool" aria-label={tt('msg.react')} onClick={(e) => react(e.currentTarget)}>
              <SmilePlus size={18} />
            </button>
          </Tip>
          <Tip label={tt('msg.reply')}>
            <button type="button" className="msg-tool" aria-label={tt('msg.reply')} onClick={() => env.onReply(msg)}>
              <Reply size={18} />
            </button>
          </Tip>
          {isMe ? (
            <Tip label={tt('msg.edit')}>
              <button type="button" className="msg-tool" aria-label={tt('msg.edit')} onClick={() => setEditing(msg.id)}>
                <Pencil size={17} />
              </button>
            </Tip>
          ) : null}
          <Tip label={tt('c.more')}>
            <button type="button" className="msg-tool" aria-label={tt('c.more')} onClick={(e) => openMenu(e.currentTarget.getBoundingClientRect(), menuItems(), 'end')}>
              <MoreHorizontal size={18} />
            </button>
          </Tip>
        </div>
      ) : null}
    </article>
  );
}

export const MessageItem = memo(MessageImpl);
