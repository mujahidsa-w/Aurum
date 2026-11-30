import { AtSign, Bookmark, Menu as MenuIcon, X } from 'lucide-react';
import { Avatar } from '../components/Avatar';
import { Button, Spinner, Tip, toastError } from '../components/ui';
import { clearInbox, deleteInboxItem, markRead, setBookmark } from '../data/api';
import { useBookmarks, useInbox, useReadStates, useServer, useUser } from '../data/hooks';
import type { Bookmark as SavedItem, InboxItem } from '../data/types';
import { useT } from '../lib/i18n';
import { navigate } from '../lib/router';
import { formatStamp } from '../lib/time';
import { mobile$ } from './state';

export function MentionsPage() {
  const t = useT();
  const items = useInbox();
  const reads = useReadStates();
  return (
    <div className="friends">
      <header className="chat-header">
        <button type="button" className="icon-btn mobile-only" aria-label={t('nav.openMenu')} onClick={() => mobile$.set('nav')}>
          <MenuIcon size={22} />
        </button>
        <div className="chat-heading">
          <AtSign size={22} className="chat-title-icon" aria-hidden />
          <h1 className="chat-title">{t('inbox.title')}</h1>
        </div>
        {items?.length ? (
          <div className="chat-tools">
            <Button variant="secondary" size="sm" onClick={() => clearInbox().catch(toastError)}>
              {t('inbox.clear')}
            </Button>
          </div>
        ) : null}
      </header>
      <div className="inbox-body">
        {items === undefined ? (
          <Spinner />
        ) : items.length === 0 ? (
          <div className="friends-empty">
            <AtSign size={40} aria-hidden className="empty-icon" />
            <p>{t('inbox.empty')}</p>
          </div>
        ) : (
          <ul className="inbox-list">
            {items.map((i) => (
              <InboxRow key={i.id} item={i} unread={i.at > (reads?.[i.serverId ? `${i.serverId}:${i.channelId}` : `dm:${i.channelId}`] ?? 0)} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function InboxRow({ item, unread }: { item: InboxItem; unread: boolean }) {
  const t = useT();
  const author = useUser(item.authorId);
  const server = useServer(item.serverId);
  const open = () => {
    if (item.serverId) {
      markRead({ serverId: item.serverId, channelId: item.channelId });
      navigate(`/channels/${item.serverId}/${item.channelId}${item.threadId ? `/t/${item.threadId}` : ''}?m=${item.messageId}`);
    }
  };
  return (
    <li className={unread ? 'inbox-row is-unread' : 'inbox-row'}>
      <button type="button" className="inbox-main" onClick={open}>
        <Avatar user={author} size={36} fallbackId={item.authorId} />
        <span className="inbox-text">
          <span className="inbox-head">
            <strong>{author?.displayName ?? '…'}</strong>
            {server ? (
              <span className="inbox-where">
                {t('inbox.in')} {server.name}
              </span>
            ) : null}
            <time>{formatStamp(item.at, t('c.today'), t('c.yesterday'))}</time>
          </span>
          <span className="inbox-snippet" dir="auto">
            {item.snippet}
          </span>
        </span>
      </button>
      <Tip label={t('c.remove')}>
        <button type="button" className="icon-btn icon-btn-sm" aria-label={t('c.remove')} onClick={() => deleteInboxItem(item.id).catch(toastError)}>
          <X size={16} />
        </button>
      </Tip>
    </li>
  );
}

export function SavedPage() {
  const t = useT();
  const items = useBookmarks();
  return (
    <div className="friends">
      <header className="chat-header">
        <button type="button" className="icon-btn mobile-only" aria-label={t('nav.openMenu')} onClick={() => mobile$.set('nav')}>
          <MenuIcon size={22} />
        </button>
        <div className="chat-heading">
          <Bookmark size={22} className="chat-title-icon" aria-hidden />
          <h1 className="chat-title">{t('eco.saved')}</h1>
        </div>
      </header>
      <div className="inbox-body">
        {items === undefined ? (
          <Spinner />
        ) : items.length === 0 ? (
          <div className="friends-empty">
            <Bookmark size={40} aria-hidden className="empty-icon" />
            <p>{t('saved.empty')}</p>
          </div>
        ) : (
          <ul className="inbox-list">
            {items.map((b) => (
              <SavedRow key={b.id} item={b} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function SavedRow({ item }: { item: SavedItem }) {
  const t = useT();
  const author = useUser(item.authorId);
  const server = useServer(item.serverId);
  const open = () =>
    navigate(item.url ? `${item.url}?m=${item.id}` : item.serverId ? `/channels/${item.serverId}/${item.channelId}?m=${item.id}` : `/channels/@me/${item.channelId}?m=${item.id}`);
  return (
    <li className="inbox-row">
      <button type="button" className="inbox-main" onClick={open}>
        <Avatar user={author} size={36} fallbackId={item.authorId} />
        <span className="inbox-text">
          <span className="inbox-head">
            <strong>{author?.displayName ?? '…'}</strong>
            {server ? (
              <span className="inbox-where">
                {t('inbox.in')} {server.name}
              </span>
            ) : null}
            <time>{formatStamp(item.at, t('c.today'), t('c.yesterday'))}</time>
          </span>
          <span className="inbox-snippet" dir="auto">
            {item.snippet}
          </span>
        </span>
      </button>
      <Tip label={t('msg.unbookmark')}>
        <button
          type="button"
          className="icon-btn icon-btn-sm"
          aria-label={t('msg.unbookmark')}
          onClick={() => setBookmark({ kind: 'channel', serverId: item.serverId, channelId: item.channelId, basePath: item.basePath }, { id: item.id, authorId: item.authorId, createdAt: item.at }, '', false).catch(toastError)}
        >
          <X size={16} />
        </button>
      </Tip>
    </li>
  );
}
