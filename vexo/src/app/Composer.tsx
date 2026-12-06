import { GiftButton } from '../components/Gifts';
import { myUid } from '../data/session';
import { sfx } from '../lib/sfx';
import { BarChart3, Clock, FileText, Hash, Mic, PlusCircle, SendHorizontal, Slash, Smile, Upload, X } from 'lucide-react';
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { closePopover, openMenu, openPopover, toast, toastError, useAutoResize } from '../components/ui';
import { useMe } from '../data/session';
import { UPLOAD_MAX, UPLOAD_MAX_PREMIUM } from '../data/economy';
import { canUploadBig, uploadProgress$ } from '../lib/bigUpload';
import { MAX_FILE, sendMessage, sendTyping, uploadFile, type OutgoingMessage } from '../data/api';
import type { Attachment, ChatTarget, Message, ServerEmoji, UserProfile } from '../data/types';
import { replaceShortcodes, searchEmoji } from '../lib/emoji';
import { formatBytes } from '../lib/image';
import { useT } from '../lib/i18n';
import { plainText } from '../lib/markdown';
import { EmojiPicker } from './EmojiPicker';
import { PollModal } from './RichMessage';
import { canRecord, RecordingBar, useRecorder } from './VoiceRecorder';
import { composerInsert$ } from './state';
import { haptic } from '../lib/haptics';
import { scheduleFrom, SendLaterModal } from './SendLater';
import { commandsFor, COMMANDS, isCommandError, runCommand, usageOf, type CommandEnv } from './Commands';

export interface ComposerHandle {
  addFiles: (files: File[]) => void;
  focus: () => void;
}

interface Suggest {
  kind: 'user' | 'channel' | 'emoji' | 'everyone' | 'custom' | 'command';
  id: string;
  label: string;
  sub?: string;
  insert: string;
  user?: UserProfile | null;
}

interface Props {
  target: ChatTarget;
  placeholder: string;
  disabledReason?: string | null;
  people: { uid: string; user: UserProfile | null | undefined; name: string }[];
  channels: { id: string; name: string }[];
  canMentionEveryone: boolean;
  replyTo: Message | null;
  onCancelReply: () => void;
  onEditLast: () => void;
  nameOf: (uid: string) => string;
  resolveOutgoing: (text: string) => { content: string; mentions: string[]; everyone: boolean };
  /** The server's own emoji. */
  customEmoji?: ServerEmoji[];
  customLabel?: string;
  /** In a space's rooms: moderation commands ("/clear 20"). */
  commands?: CommandEnv | null;
  /** A short line under the box, e.g. slowmode. */
  note?: string | null;
}

interface Pending {
  key: string;
  file: File;
  preview: string | null;
}

const draftKey = (t: ChatTarget) => `vexo:draft:${t.basePath}`;

export const Composer = forwardRef<ComposerHandle, Props>(function Composer(props, ref) {
  // One-to-one conversations get a gift button (the other person is the one to receive it).
  const others = props.people.filter((p) => p.uid !== myUid());
  const giftTo = props.target.kind === 'dm' && others.length === 1 ? others[0].uid : null;
  const t = useT();
  const { target } = props;
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(draftKey(target)) ?? '';
    } catch {
      return '';
    }
  });
  const [files, setFiles] = useState<Pending[]>([]);
  const [sending, setSending] = useState(false);
  const progress = uploadProgress$.use();
  const me = useMe();
  const [suggest, setSuggest] = useState<{ items: Suggest[]; start: number; end: number; index: number } | null>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const gifInput = useRef<HTMLInputElement>(null);
  const [pollOpen, setPollOpen] = useState(false);
  const [laterText, setLaterText] = useState<string | null>(null);
  const lastSent = useRef(0);
  const dismissed = useRef<string | null>(null);
  const recorder = useRecorder();
  const caret = useRef<number | null>(null);
  useAutoResize(ta, value, 300);
  // Put the caret where an insertion ended, in the same frame as the new value.
  useLayoutEffect(() => {
    if (caret.current === null || !ta.current) return;
    ta.current.focus();
    ta.current.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [value]);

  useImperativeHandle(ref, () => ({
    addFiles: (list) => addFiles(list),
    focus: () => ta.current?.focus(),
  }));

  // Save draft per conversation.
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        if (value) localStorage.setItem(draftKey(target), value);
        else localStorage.removeItem(draftKey(target));
      } catch {
        /* ignore */
      }
    }, 300);
    return () => clearTimeout(id);
  }, [value, target]);

  useEffect(() => {
    if (props.replyTo) ta.current?.focus();
  }, [props.replyTo]);

  // "Mention" actions elsewhere insert text here.
  const insert = composerInsert$.use();
  useEffect(() => {
    if (!insert) return;
    setValue((v) => (v && !v.endsWith(' ') ? v + ' ' : v) + insert.text);
    requestAnimationFrame(() => ta.current?.focus());
  }, [insert]);

  // Close suggestions when clicking elsewhere.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!suggest) return;
    const onDown = (e: PointerEvent) => {
      if (root.current && e.target instanceof Node && !root.current.contains(e.target)) setSuggest(null);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [suggest]);

  // Typing anywhere focuses the composer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable)) return;
      if (document.querySelector('.modal-backdrop,.popover,.menu')) return;
      ta.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function addFiles(list: File[]) {
    const next: Pending[] = [];
    for (const f of list.slice(0, 10)) {
      const isImg = /^image\/(png|jpe?g|webp|bmp|avif)$/.test(f.type);
      const max = !canUploadBig() ? MAX_FILE : me?.premium ? UPLOAD_MAX_PREMIUM : UPLOAD_MAX;
      if (!isImg && f.size > max) {
        toast(max === UPLOAD_MAX ? t('msg.tooBigFree', { name: f.name }) : max === UPLOAD_MAX_PREMIUM ? t('msg.tooBigPremium', { name: f.name }) : t('msg.tooBig', { name: f.name }), 'error');
        continue;
      }
      next.push({ key: Math.random().toString(36).slice(2), file: f, preview: f.type.startsWith('image/') ? URL.createObjectURL(f) : null });
    }
    setFiles((cur) => [...cur, ...next].slice(0, 10));
    ta.current?.focus();
  }

  const computeSuggest = (text: string, caret: number) => {
    // Closed with Escape: stay closed until the text changes.
    if (dismissed.current !== null) {
      if (dismissed.current === text) return setSuggest(null);
      dismissed.current = null;
    }
    const before = text.slice(0, caret);
    // "/" at the start lists the commands you may use.
    const cmd = props.commands ? before.match(/^\/([a-z]*)$/i) : null;
    if (cmd && props.commands) {
      const items = commandsFor(props.commands, cmd[1]).map((c): Suggest => ({ kind: 'command', id: c.name, label: usageOf(c), sub: t(c.desc), insert: `/${c.name} ` }));
      return setSuggest(items.length ? { items, start: 0, end: caret, index: 0 } : null);
    }
    const m = before.match(/(^|\s)([@#:])([\p{L}\p{N}_.-]*)$/u);
    if (!m) return setSuggest(null);
    const trigger = m[2];
    const q = m[3].toLowerCase();
    const start = caret - m[3].length - 1;
    let items: Suggest[] = [];
    if (trigger === '@') {
      items = props.people
        .filter((p) => p.user && (p.user.username.includes(q) || p.name.toLowerCase().includes(q)))
        .slice(0, 8)
        .map((p) => ({ kind: 'user', id: p.uid, label: p.name, sub: p.user!.username, insert: `@${p.user!.username} `, user: p.user }));
      if (props.canMentionEveryone && 'everyone'.startsWith(q)) items.push({ kind: 'everyone', id: 'everyone', label: '@everyone', insert: '@everyone ' });
    } else if (trigger === '#') {
      items = props.channels
        .filter((c) => c.name.toLowerCase().includes(q))
        .slice(0, 8)
        .map((c) => ({ kind: 'channel', id: c.id, label: c.name, insert: `#${c.name} ` }));
    } else if (trigger === ':' && q.length >= 2) {
      const own: Suggest[] = (props.customEmoji ?? [])
        .filter((c) => c.name.toLowerCase().includes(q))
        .slice(0, 4)
        .map((c) => ({ kind: 'custom', id: c.id, label: c.data, sub: `:${c.name}:`, insert: `<:${c.name}:${c.id}> ` }));
      items = [...own, ...searchEmoji(q, 8 - own.length).map((e): Suggest => ({ kind: 'emoji', id: e.e, label: e.e, sub: `:${e.n}:`, insert: e.e + ' ' }))];
    }
    setSuggest(items.length ? { items, start, end: caret, index: 0 } : null);
  };

  const applySuggest = (s: Suggest) => {
    if (!suggest) return;
    const next = value.slice(0, suggest.start) + s.insert + value.slice(suggest.end);
    caret.current = suggest.start + s.insert.length;
    setValue(next);
    setSuggest(null);
  };

  const replyRef = () => {
    const reply = props.replyTo;
    return reply ? { id: reply.id, authorId: reply.authorId, snippet: plainText(reply.content, props.nameOf).slice(0, 140) || (reply.attachments.length ? '📎' : '') } : null;
  };

  /** Stickers, GIFs, polls and voice messages: no text of their own. */
  const sendSpecial = async (extra: Partial<OutgoingMessage>, snippet: string) => {
    const replyTo = replyRef();
    props.onCancelReply();
    try {
      await sendMessage(target, { content: '', mentions: [], mentionsEveryone: false, attachments: [], replyTo, inboxSnippet: snippet, ...extra });
    } catch (e) {
      toastError(e);
    }
  };

  const record = async () => {
    haptic('press');
    try {
      const r = await recorder.start();
      if (!r) return;
      setSending(true);
      const a = await uploadFile(r.file);
      await sendSpecial({ attachments: [{ ...a, dur: r.dur, wave: r.wave }] }, `🎤 ${t('vm.voiceMessage')}`);
    } catch (e) {
      const name = (e as { name?: string }).name;
      if (name === 'NotAllowedError' || name === 'NotFoundError') toast(t('vm.noMic'), 'error');
      else if ((e as Error).message === 'unsupported') toast(t('vm.unsupported'), 'error');
      else toastError(e);
    } finally {
      setSending(false);
    }
  };

  const send = async () => {
    if (sending) return;
    haptic('tap');
    const raw = replaceShortcodes(value.trim());
    if (!raw && files.length === 0) return;
    if (props.commands && /^\/[a-z]/i.test(raw) && !files.length) {
      if (/^\/help\s*$/i.test(raw)) {
        setValue('/');
        computeSuggest('/', 1);
        return;
      }
      setSending(true);
      try {
        const msg = await runCommand(props.commands, raw);
        setValue('');
        setSuggest(null);
        toast(msg, 'success');
      } catch (e) {
        if (isCommandError(e)) toast(e.message, 'error');
        else toastError(e);
      } finally {
        setSending(false);
      }
      return;
    }
    if (raw.length > 4000) {
      toast(t('msg.tooLong'), 'error');
      return;
    }
    // Slowmode: wait between messages (the rules enforce it too).
    if (target.slowmode && lastSent.current && Date.now() - lastSent.current < target.slowmode * 1000) {
      toast(t('block.wait', { n: Math.ceil((target.slowmode * 1000 - (Date.now() - lastSent.current)) / 1000) }), 'info');
      return;
    }
    const out = props.resolveOutgoing(raw);
    const pending = files;
    const reply = props.replyTo;
    setValue('');
    setFiles([]);
    setSuggest(null);
    props.onCancelReply();
    setSending(pending.length > 0);
    try {
      let attachments: Attachment[] = [];
      if (pending.length) {
        attachments = [];
        for (const p of pending) {
          try {
            attachments.push(await uploadFile(p.file));
          } catch (e) {
            const m = (e as Error).message;
            if (m === 'too-big') toast(t('msg.tooBig', { name: p.file.name }), 'error');
            else if (m === 'too-big-free') toast(t('msg.tooBigFree', { name: p.file.name }), 'error');
            else if (m === 'too-big-premium') toast(t('msg.tooBigPremium', { name: p.file.name }), 'error');
            else toastError(e);
          }
        }
        if (!attachments.length && !out.content) return;
      }
      lastSent.current = Date.now();
      sfx('send');
      await sendMessage(target, {
        content: out.content,
        mentions: out.mentions,
        mentionsEveryone: out.everyone,
        attachments,
        replyTo: reply ? { id: reply.id, authorId: reply.authorId, snippet: plainText(reply.content, props.nameOf).slice(0, 140) || (reply.attachments.length ? '📎' : '') } : null,
        inboxSnippet: plainText(out.content, props.nameOf),
      });
    } catch (e) {
      toastError(e);
      setValue(raw);
    } finally {
      setSending(false);
      pending.forEach((p) => p.preview && URL.revokeObjectURL(p.preview));
    }
  };

  if (props.disabledReason) {
    return (
      <div className="composer is-disabled">
        <div className="composer-box">
          <p className="composer-disabled">{props.disabledReason}</p>
        </div>
      </div>
    );
  }

  const left = 4000 - value.length;
  const typing = props.commands ? value.match(/^\/([a-z]+)\s/i) : null;
  const hint = typing ? COMMANDS.find((c) => c.name === typing[1].toLowerCase()) : null;
  return (
    <div className="composer" ref={root}>
      {hint && !suggest ? (
        <div className="command-hint" role="status">
          <code>{usageOf(hint)}</code>
          <span>{t(hint.desc)}</span>
        </div>
      ) : null}
      {suggest ? (
        <div className="suggest" role="listbox">
          {suggest.items.map((s, i) => (
            <button
              key={s.kind + s.id}
              type="button"
              role="option"
              aria-selected={i === suggest.index}
              className={i === suggest.index ? 'suggest-item is-active' : 'suggest-item'}
              onMouseDown={(e) => {
                e.preventDefault();
                applySuggest(s);
              }}
              onMouseEnter={() => setSuggest({ ...suggest, index: i })}
            >
              {s.kind === 'user' ? (
                <Avatar user={s.user} size={24} status />
              ) : s.kind === 'channel' ? (
                <Hash size={18} />
              ) : s.kind === 'emoji' ? (
                <span className="suggest-emoji">{s.label}</span>
              ) : s.kind === 'custom' ? (
                <img className="custom-emoji" src={s.label} alt="" width={22} height={22} />
              ) : s.kind === 'command' ? (
                <span className="suggest-cmd" aria-hidden>
                  <Slash size={14} />
                </span>
              ) : null}
              {s.kind !== 'emoji' && s.kind !== 'custom' ? <span className="suggest-label">{s.label}</span> : null}
              {s.sub ? <span className="suggest-sub">{s.sub}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
      {props.replyTo ? (
        <div className="composer-reply">
          <span>
            {t('msg.replyingTo', { name: '' })}
            <strong>{props.nameOf(props.replyTo.authorId)}</strong>
          </span>
          <button type="button" className="icon-btn icon-btn-sm" aria-label={t('c.cancel')} onClick={props.onCancelReply}>
            <X size={16} />
          </button>
        </div>
      ) : null}
      {files.length ? (
        <div className="composer-files">
          {files.map((p) => (
            <figure key={p.key} className="composer-file">
              {p.preview ? <img src={p.preview} alt="" /> : <FileText size={36} aria-hidden />}
              <figcaption>
                <span className="composer-file-name">{p.file.name}</span>
                <span className="composer-file-size">{formatBytes(p.file.size)}</span>
              </figcaption>
              <button type="button" className="composer-file-x" aria-label={t('c.remove')} onClick={() => setFiles((l) => l.filter((x) => x.key !== p.key))}>
                <X size={14} />
              </button>
            </figure>
          ))}
        </div>
      ) : null}
      <div className={['composer-box', (props.replyTo || files.length) && 'is-attached'].filter(Boolean).join(' ')}>
        <button
          type="button"
          className="composer-btn"
          aria-label={t('msg.attach')}
          title={t('msg.attach')}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            openMenu(new DOMRect(r.left, r.top - 6, r.width, 0), [
              { label: t('msg.uploadFile'), icon: <Upload size={16} />, onSelect: () => fileInput.current?.click() },
              { label: t('poll.create'), icon: <BarChart3 size={16} />, onSelect: () => setPollOpen(true) },
              {
                label: t('later.title'),
                icon: <Clock size={16} />,
                onSelect: () => {
                  const raw = replaceShortcodes(value.trim());
                  if (!raw) toast(t('later.writeFirst'), 'info');
                  else if (raw.length > 4000) toast(t('msg.tooLong'), 'error');
                  else setLaterText(raw);
                },
              },
            ]);
          }}
        >
          <PlusCircle size={22} />
        </button>
        <input
          ref={gifInput}
          type="file"
          accept="image/gif"
          hidden
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []));
            e.target.value = '';
          }}
        />
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []));
            e.target.value = '';
          }}
        />
        <div className="composer-pill">
          <textarea
          ref={ta}
          className="composer-input"
          rows={1}
          dir="auto"
          value={value}
          placeholder={props.placeholder}
          aria-label={props.placeholder}
          maxLength={4200}
          onChange={(e) => {
            setValue(e.target.value);
            computeSuggest(e.target.value, e.target.selectionStart);
            if (e.target.value.trim()) sendTyping(target);
          }}
          onSelect={(e) => {
            const el = e.currentTarget;
            if (suggest) computeSuggest(el.value, el.selectionStart);
          }}
          onPaste={(e) => {
            const list = Array.from(e.clipboardData.files);
            if (list.length) {
              e.preventDefault();
              addFiles(list);
            }
          }}
          onKeyDown={(e) => {
            if (suggest) {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                const n = suggest.items.length;
                setSuggest({ ...suggest, index: (suggest.index + (e.key === 'ArrowDown' ? 1 : n - 1)) % n });
                return;
              }
              const pick = suggest.items[suggest.index];
              // "/lock" typed in full: Enter runs it rather than completing it.
              if (e.key === 'Enter' && pick.kind === 'command' && value.trim() === pick.insert.trim()) {
                e.preventDefault();
                setSuggest(null);
                send();
                return;
              }
              if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault();
                applySuggest(pick);
                return;
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                dismissed.current = value;
                setSuggest(null);
                return;
              }
            }
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            } else if (e.key === 'Escape' && props.replyTo) {
              e.preventDefault();
              props.onCancelReply();
            } else if (e.key === 'ArrowUp' && !value) {
              e.preventDefault();
              props.onEditLast();
            }
          }}
        />
        <button
          type="button"
          className="composer-btn"
          aria-label={t('msg.emoji')}
          title={t('msg.emoji')}
          onClick={(e) =>
            openPopover(
              e.currentTarget,
              <EmojiPicker
                custom={props.customEmoji}
                customLabel={props.customLabel}
                onPick={(emo) => {
                  closePopover();
                  const pos = ta.current?.selectionStart ?? value.length;
                  caret.current = pos + emo.length;
                  setValue(value.slice(0, pos) + emo + value.slice(pos));
                }}
                onSticker={(code) => {
                  closePopover();
                  sendSpecial({ sticker: code }, `🖼️ ${t('pick.sticker')}`);
                }}
                onGif={(gif) => {
                  closePopover();
                  sendSpecial({ gif }, 'GIF');
                }}
                onUploadGif={() => {
                  closePopover();
                  gifInput.current?.click();
                }}
              />,
              'top',
              'end',
            )
          }
        >
          <Smile size={22} />
        </button>
        {giftTo ? <GiftButton target={props.target} to={giftTo} /> : null}
        </div>
        {!value.trim() && !files.length && canRecord() ? (
          <button type="button" className="composer-btn composer-mic" aria-label={t('vm.record')} title={t('vm.record')} disabled={sending} onClick={record}>
            <Mic size={22} />
          </button>
        ) : (
          <button type="button" className="composer-send" aria-label={t('msg.send')} disabled={(!value.trim() && !files.length) || sending} onClick={send}>
            <SendHorizontal size={20} className="flip-rtl" />
          </button>
        )}
        {recorder.live ? <RecordingBar live={recorder.live} onCancel={() => recorder.stop(false)} onSend={() => recorder.stop(true)} /> : null}
      </div>
      {laterText !== null ? (
        <SendLaterModal
          text={laterText}
          onClose={() => setLaterText(null)}
          onSchedule={async (when) => {
            const out = props.resolveOutgoing(laterText);
            await scheduleFrom(target, out, plainText(out.content, props.nameOf), when);
            setValue('');
          }}
        />
      ) : null}
      {pollOpen ? (
        <PollModal
          onClose={() => setPollOpen(false)}
          onSend={(poll) => sendSpecial({ poll }, `📊 ${poll.q}`)}
        />
      ) : null}
      {left < 300 ? <p className={left < 0 ? 'composer-limit is-over' : 'composer-limit'}>{t('msg.limit', { n: left })}</p> : null}
      {sending ? <p className="composer-status">{progress !== null ? t('msg.uploadingPct', { n: Math.round(progress * 100) }) : t('msg.uploading')}</p> : props.note ? <p className="composer-status">{props.note}</p> : null}
    </div>
  );
});
