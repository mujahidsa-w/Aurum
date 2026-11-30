import { Fragment, useState, type ReactNode, type MouseEvent } from 'react';

export interface MdContext {
  userName: (uid: string) => string;
  channelName: (cid: string) => string | undefined;
  onUser?: (uid: string, e: MouseEvent<HTMLElement>) => void;
  onChannel?: (cid: string) => void;
  me?: string;
  everyoneLabel: string;
  spoilerLabel: string;
  /** A server's own emoji picture by id. */
  emoji?: (id: string) => string | undefined;
}

const INLINE =
  /(?<code>`[^`\n]+`)|(?<spoiler>\|\|[\s\S]+?\|\|)|(?<bold>\*\*[\s\S]+?\*\*)|(?<under>__[\s\S]+?__)|(?<strike>~~[\s\S]+?~~)|(?<ital>\*[^*\s][^*\n]*?\*|(?<![\p{L}\p{N}])_[^_\n]+?_(?![\p{L}\p{N}]))|(?<mlink>\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))|(?<url>https?:\/\/[^\s<]+[^\s<.,:;"')\]!?])|(?<user><@[A-Za-z0-9]+>)|(?<chan><#[A-Za-z0-9]+>)|(?<every>@(?:everyone|here)(?![\p{L}\p{N}_]))|(?<cemoji><:[A-Za-z0-9_]{2,32}:[A-Za-z0-9]{4,40}>)/gu;

function Spoiler({ children, label }: { children: ReactNode; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span
      className={open ? 'md-spoiler is-open' : 'md-spoiler'}
      role="button"
      tabIndex={open ? -1 : 0}
      aria-label={open ? undefined : label}
      onClick={(e) => {
        if (!open) {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }
      }}
      onKeyDown={(e) => {
        if (!open && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          setOpen(true);
        }
      }}
    >
      <span className="md-spoiler-inner">{children}</span>
    </span>
  );
}

function safeHref(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

export function renderInline(text: string, ctx: MdContext, depth = 0): ReactNode[] {
  if (depth > 6) return [text];
  const out: ReactNode[] = [];
  let last = 0;
  let k = 0;
  INLINE.lastIndex = 0;
  const re = new RegExp(INLINE.source, 'gu');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const g = m.groups!;
    const key = `${depth}-${k++}`;
    const tok = m[0];
    if (g.code) out.push(<code key={key} className="md-code">{tok.slice(1, -1)}</code>);
    else if (g.spoiler)
      out.push(
        <Spoiler key={key} label={ctx.spoilerLabel}>
          {renderInline(tok.slice(2, -2), ctx, depth + 1)}
        </Spoiler>,
      );
    else if (g.bold) out.push(<strong key={key}>{renderInline(tok.slice(2, -2), ctx, depth + 1)}</strong>);
    else if (g.under) out.push(<u key={key}>{renderInline(tok.slice(2, -2), ctx, depth + 1)}</u>);
    else if (g.strike) out.push(<s key={key}>{renderInline(tok.slice(2, -2), ctx, depth + 1)}</s>);
    else if (g.ital) out.push(<em key={key}>{renderInline(tok.slice(1, -1), ctx, depth + 1)}</em>);
    else if (g.mlink) {
      const close = tok.indexOf('](');
      const label = tok.slice(1, close);
      const href = safeHref(tok.slice(close + 2, -1));
      out.push(
        href ? (
          <a key={key} className="md-link" href={href} target="_blank" rel="noopener noreferrer" title={href}>
            {renderInline(label, ctx, depth + 1)}
          </a>
        ) : (
          tok
        ),
      );
    } else if (g.url) {
      const href = safeHref(tok);
      out.push(
        href ? (
          <a key={key} className="md-link" href={href} target="_blank" rel="noopener noreferrer" dir="ltr">
            {tok}
          </a>
        ) : (
          tok
        ),
      );
    } else if (g.user) {
      const uid = tok.slice(2, -1);
      out.push(
        <span
          key={key}
          className={uid === ctx.me ? 'md-mention is-me' : 'md-mention'}
          role="button"
          tabIndex={0}
          onClick={(e) => ctx.onUser?.(uid, e)}
        >
          @{ctx.userName(uid)}
        </span>,
      );
    } else if (g.chan) {
      const cid = tok.slice(2, -1);
      const name = ctx.channelName(cid);
      out.push(
        name ? (
          <span key={key} className="md-mention" role="button" tabIndex={0} onClick={() => ctx.onChannel?.(cid)}>
            #{name}
          </span>
        ) : (
          <span key={key} className="md-mention is-muted">#…</span>
        ),
      );
    } else if (g.cemoji) {
      const [, name, id] = /^<:([^:]+):([^>]+)>$/.exec(tok)!;
      const src = ctx.emoji?.(id);
      out.push(src ? <img key={key} className="md-emoji" src={src} alt={`:${name}:`} title={`:${name}:`} draggable={false} /> : `:${name}:`);
    } else if (g.every) {
      out.push(
        <span key={key} className="md-mention is-everyone">
          @{tok.slice(1) === 'everyone' ? ctx.everyoneLabel : tok.slice(1)}
        </span>,
      );
    }
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function renderBlocks(text: string, ctx: MdContext, keyBase: string): ReactNode[] {
  const lines = text.split('\n');
  const out: ReactNode[] = [];
  let buf: string[] = [];
  let quote: string[] = [];
  let list: string[] = [];
  let k = 0;
  const flushText = () => {
    if (!buf.length) return;
    out.push(<Fragment key={`${keyBase}t${k++}`}>{renderInline(buf.join('\n'), ctx)}</Fragment>);
    buf = [];
  };
  const flushQuote = () => {
    if (!quote.length) return;
    out.push(
      <blockquote key={`${keyBase}q${k++}`} className="md-quote" dir="auto">
        {renderInline(quote.join('\n'), ctx)}
      </blockquote>,
    );
    quote = [];
  };
  const flushList = () => {
    if (!list.length) return;
    out.push(
      <ul key={`${keyBase}l${k++}`} className="md-list">
        {list.map((item, i) => (
          <li key={i} dir="auto">
            {renderInline(item, ctx)}
          </li>
        ))}
      </ul>,
    );
    list = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const q = line.match(/^>\s?(.*)$/);
    const h = line.match(/^(#{1,3})\s+(.+)$/);
    const li = line.match(/^\s*[-*]\s+(.+)$/);
    if (q) {
      flushText();
      flushList();
      quote.push(q[1]);
    } else if (h) {
      flushText();
      flushQuote();
      flushList();
      const level = h[1].length;
      out.push(
        <div key={`${keyBase}h${k++}`} className={`md-h md-h${level}`} dir="auto">
          {renderInline(h[2], ctx)}
        </div>,
      );
    } else if (li) {
      flushText();
      flushQuote();
      list.push(li[1]);
    } else {
      flushQuote();
      flushList();
      // keep the newline that separated this line from a block above out of the text
      buf.push(line);
    }
  }
  flushText();
  flushQuote();
  flushList();
  return out;
}

export function renderMarkdown(text: string, ctx: MdContext): ReactNode {
  const parts: ReactNode[] = [];
  const re = /```(?:([a-zA-Z0-9+#.-]{1,20})\n)?([\s\S]*?)```/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(...renderBlocks(text.slice(last, m.index).replace(/\n$/, ''), ctx, `b${k}`));
    parts.push(
      <pre key={`pre${k}`} className="md-pre" dir="ltr">
        {m[1] ? <span className="md-lang">{m[1]}</span> : null}
        <code>{m[2].replace(/^\n/, '').replace(/\n$/, '')}</code>
      </pre>,
    );
    k++;
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(...renderBlocks(text.slice(last).replace(/^\n/, ''), ctx, `b${k}`));
  return parts;
}

/** Plain-text preview: strips markup and resolves mentions. */
export function plainText(text: string, userName: (uid: string) => string) {
  return text
    .replace(/```[\s\S]*?```/g, '[code]')
    .replace(/<@([A-Za-z0-9]+)>/g, (_, uid) => '@' + userName(uid))
    .replace(/<#[A-Za-z0-9]+>/g, '#channel')
    .replace(/<:([A-Za-z0-9_]{2,32}):[A-Za-z0-9]{4,40}>/g, ':$1:')
    .replace(/\|\|[\s\S]+?\|\|/g, '▒▒▒▒')
    .replace(/(\*\*|__|~~|`)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractImageUrls(text: string): string[] {
  const out: string[] = [];
  const re = /https?:\/\/[^\s<]+?\.(?:png|jpe?g|gif|webp|avif)(?:\?[^\s<]*)?(?=\s|$)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) && out.length < 4) if (safeHref(m[0])) out.push(m[0]);
  return out;
}
