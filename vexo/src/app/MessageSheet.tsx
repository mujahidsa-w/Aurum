import { AlarmClock, Bookmark, BookmarkMinus, Copy, Flag, Forward, Hash, Link2, MailOpen, MessagesSquare, Pencil, Pin, PinOff, Reply, SmilePlus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  closeSheet,
  confirmDialog,
  copyText,
  openMenu,
  openSheet,
  SheetGroup,
  SheetItem,
  toast,
  toastError,
  type MenuItem,
} from '../components/ui';
import { addReminder, deleteMessage, markUnread, setBookmark, setPinned, toggleReaction } from '../data/api';
import { targetUrl, type Message } from '../data/types';
import { getRecent, pushRecent, QUICK_REACTIONS } from '../lib/emoji';
import { t, useT } from '../lib/i18n';
import { plainText } from '../lib/markdown';
import { scheduleNative } from '../lib/native';
import { prefs, setPref } from '../lib/prefs';
import { publicOrigin } from '../lib/native';
import { EmojiPicker } from './EmojiPicker';
import type { MsgEnv } from './Message';
import { openOverlay } from './state';

/** Everything you can do with a message, shared by the touch sheet and the right-click menu. */
export function messageActions(msg: Message, env: MsgEnv, startEdit: () => void) {
  const isMe = msg.authorId === env.me;
  const snippet = plainText(msg.content, env.nameOf) || (msg.attachments.length ? '📎' : '');
  const url = `${targetUrl(env.target)}?m=${msg.id}`;
  const saved = env.bookmarks.has(msg.id);
  return {
    isMe,
    canEdit: isMe && msg.kind === 'default',
    canDelete: isMe || env.canManage,
    react: (emo: string) => {
      pushRecent(emo);
      const has = (msg.reactions[emo] ?? []).includes(env.me);
      toggleReaction(env.target, msg.id, emo, !has).catch(toastError);
    },
    reply: () => env.onReply(msg),
    edit: startEdit,
    forward: () => openOverlay({ kind: 'forward', target: env.target, msg, from: env.where }),
    /** Threads start from messages in server text channels. */
    canThread: env.target.kind === 'channel' && msg.kind === 'default' && !!env.onThread,
    thread: () => env.onThread?.(msg),
    copyText: () => copyText(msg.content.replace(/<@([A-Za-z0-9]+)>/g, (_, u) => '@' + env.nameOf(u))),
    markUnread: () => markUnread(env.target, msg).catch(toastError),
    pin: () => setPinned(env.target, msg.id, !msg.pinned).catch(toastError),
    saved,
    bookmark: () =>
      setBookmark(env.target, msg, snippet, !saved)
        .then(() => !saved && toast(t('msg.savedToast'), 'success'))
        .catch(toastError),
    remind: async (minutes: number | 'tomorrow') => {
      let due: number;
      if (minutes === 'tomorrow') {
        const d = new Date();
        d.setDate(d.getDate() + 1);
        d.setHours(9, 0, 0, 0);
        due = d.getTime();
      } else due = Date.now() + minutes * 60000;
      try {
        const id = await addReminder(url, `${env.nameOf(msg.authorId)}: ${snippet}`, due);
        scheduleNative(id, due, t('msg.reminderTitle'), `${env.nameOf(msg.authorId)}: ${snippet}`, url);
        toast(t('msg.reminderSet'), 'success');
      } catch (e) {
        toastError(e);
      }
    },
    copyLink: () => copyText(`${publicOrigin()}${url}`),
    copyId: () => copyText(msg.id),
    remove: async (skipConfirm = false) => {
      if (skipConfirm || (await confirmDialog({ title: t('msg.delete'), body: t('msg.deleteConfirm'), danger: true, confirmLabel: t('c.delete') })))
        deleteMessage(env.target, msg.id, msg.attachments, msg.authorId).catch(toastError);
    },
    report: () => openOverlay({ kind: 'report', target: env.target, msg, snippet }),
  };
}

export function messageMenuItems(msg: Message, env: MsgEnv, startEdit: () => void, onReact: () => void): MenuItem[] {
  const a = messageActions(msg, env, startEdit);
  const items: MenuItem[] = [{ label: t('msg.react'), icon: <SmilePlus size={16} />, onSelect: onReact }];
  if (msg.kind === 'default') items.push({ label: t('msg.reply'), icon: <Reply size={16} />, onSelect: a.reply });
  if (a.canEdit) items.push({ label: t('msg.edit'), icon: <Pencil size={16} />, onSelect: a.edit });
  if (msg.kind === 'default') items.push({ label: t('msg.forward'), icon: <Forward size={16} />, onSelect: a.forward });
  if (a.canThread) items.push({ label: env.threadOf?.(msg.id) ? t('th.open') : t('th.create'), icon: <MessagesSquare size={16} />, onSelect: a.thread });
  items.push({ separator: true });
  if (msg.content) items.push({ label: t('msg.copyText'), icon: <Copy size={16} />, onSelect: a.copyText });
  items.push({ label: t('msg.markUnread'), icon: <MailOpen size={16} />, onSelect: a.markUnread });
  if (env.canPin) items.push({ label: msg.pinned ? t('msg.unpin') : t('msg.pin'), icon: msg.pinned ? <PinOff size={16} /> : <Pin size={16} />, onSelect: a.pin });
  items.push({ label: a.saved ? t('msg.unbookmark') : t('msg.bookmark'), icon: a.saved ? <BookmarkMinus size={16} /> : <Bookmark size={16} />, onSelect: a.bookmark });
  items.push({
    label: t('msg.remind'),
    icon: <AlarmClock size={16} />,
    onSelect: (e) => {
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      setTimeout(
        () =>
          openMenu(new DOMRect(r.left, r.top, r.width, r.height), [
            { label: t('msg.remind20m'), onSelect: () => a.remind(20) },
            { label: t('msg.remind1h'), onSelect: () => a.remind(60) },
            { label: t('msg.remind3h'), onSelect: () => a.remind(180) },
            { label: t('msg.remindTomorrow'), onSelect: () => a.remind('tomorrow') },
          ]),
        0,
      );
    },
  });
  items.push({ label: t('msg.copyLink'), icon: <Link2 size={16} />, onSelect: a.copyLink });
  items.push({ label: t('msg.copyId'), icon: <Hash size={16} />, onSelect: a.copyId });
  items.push({ separator: true });
  if (a.canDelete) items.push({ label: t('msg.delete'), icon: <Trash2 size={16} />, danger: true, onSelect: (e) => a.remove((e as React.MouseEvent).shiftKey) });
  if (!a.isMe) items.push({ label: t('msg.report'), icon: <Flag size={16} />, danger: true, onSelect: a.report });
  return items;
}

function quickEmoji() {
  const list = [...getRecent(), ...QUICK_REACTIONS].filter((e, i, arr) => arr.indexOf(e) === i);
  return list.slice(0, 5);
}

function MessageSheet({ msg, env, startEdit }: { msg: Message; env: MsgEnv; startEdit: () => void }) {
  const tt = useT();
  const doubleTap = prefs.use((p) => p.doubleTap);
  const [view, setView] = useState<'main' | 'emoji' | 'doubletap' | 'remind'>('main');
  const a = messageActions(msg, env, startEdit);
  const run = (fn: () => unknown) => () => {
    closeSheet();
    fn();
  };

  if (view === 'emoji' || view === 'doubletap') {
    return (
      <div className="sheet-emoji">
        <EmojiPicker
          onPick={(emo) => {
            if (view === 'doubletap') {
              setPref('doubleTap', emo);
              setView('main');
            } else {
              closeSheet();
              a.react(emo);
            }
          }}
        />
      </div>
    );
  }
  if (view === 'remind') {
    return (
      <SheetGroup>
        <SheetItem icon={<AlarmClock size={20} />} label={tt('msg.remind20m')} onSelect={run(() => a.remind(20))} />
        <SheetItem icon={<AlarmClock size={20} />} label={tt('msg.remind1h')} onSelect={run(() => a.remind(60))} />
        <SheetItem icon={<AlarmClock size={20} />} label={tt('msg.remind3h')} onSelect={run(() => a.remind(180))} />
        <SheetItem icon={<AlarmClock size={20} />} label={tt('msg.remindTomorrow')} onSelect={run(() => a.remind('tomorrow'))} />
      </SheetGroup>
    );
  }
  return (
    <>
      <div className="sheet-reacts">
        {quickEmoji().map((emo) => (
          <button key={emo} type="button" className="sheet-react" aria-label={`${tt('msg.react')} ${emo}`} onClick={run(() => a.react(emo))}>
            {emo}
          </button>
        ))}
        <button type="button" className="sheet-react" aria-label={tt('msg.react')} onClick={() => setView('emoji')}>
          <SmilePlus size={24} />
        </button>
      </div>
      <p className="sheet-hint">
        {tt('msg.doubleTap', { emoji: doubleTap })}{' '}
        <button type="button" className="sheet-hint-edit" onClick={() => setView('doubletap')}>
          {tt('msg.doubleTapEdit')}
        </button>
      </p>
      {msg.kind === 'default' ? (
        <SheetGroup>
          {a.canEdit ? <SheetItem icon={<Pencil size={20} />} label={tt('msg.edit')} onSelect={run(a.edit)} /> : null}
          <SheetItem icon={<Reply size={20} />} label={tt('msg.reply')} onSelect={run(a.reply)} />
          <SheetItem icon={<Forward size={20} />} label={tt('msg.forward')} onSelect={run(a.forward)} />
          {a.canThread ? <SheetItem icon={<MessagesSquare size={20} />} label={env.threadOf?.(msg.id) ? tt('th.open') : tt('th.create')} onSelect={run(a.thread)} /> : null}
        </SheetGroup>
      ) : null}
      <SheetGroup>
        {msg.content ? <SheetItem icon={<Copy size={20} />} label={tt('msg.copyText')} onSelect={run(a.copyText)} /> : null}
        <SheetItem icon={<MailOpen size={20} />} label={tt('msg.markUnread')} onSelect={run(a.markUnread)} />
        {env.canPin ? <SheetItem icon={msg.pinned ? <PinOff size={20} /> : <Pin size={20} />} label={msg.pinned ? tt('msg.unpin') : tt('msg.pin')} onSelect={run(a.pin)} /> : null}
        <SheetItem icon={a.saved ? <BookmarkMinus size={20} /> : <Bookmark size={20} />} label={a.saved ? tt('msg.unbookmark') : tt('msg.bookmark')} onSelect={run(a.bookmark)} />
        <SheetItem icon={<AlarmClock size={20} />} label={tt('msg.remind')} chevron onSelect={() => setView('remind')} />
        <SheetItem icon={<Link2 size={20} />} label={tt('msg.copyLink')} onSelect={run(a.copyLink)} />
        <SheetItem icon={<Hash size={20} />} label={tt('msg.copyId')} onSelect={run(a.copyId)} />
      </SheetGroup>
      <SheetGroup>
        {a.canDelete ? <SheetItem icon={<Trash2 size={20} />} label={tt('msg.delete')} danger onSelect={run(() => a.remove())} /> : null}
        {!a.isMe ? <SheetItem icon={<Flag size={20} />} label={tt('msg.report')} danger onSelect={run(a.report)} /> : null}
      </SheetGroup>
    </>
  );
}

export function openMessageSheet(msg: Message, env: MsgEnv, startEdit: () => void) {
  openSheet(<MessageSheet msg={msg} env={env} startEdit={startEdit} />);
}
