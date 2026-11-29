import { AtSign, Menu as MenuIcon, X } from 'lucide-react';
import { Avatar } from '../components/Avatar';
import { Button, Spinner, Tip, toastError } from '../components/ui';
import { clearInbox, deleteInboxItem, markRead } from '../data/api';
import { useInbox, useReadStates, useServer, useUser } from '../data/hooks';
import type { InboxItem } from '../data/types';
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
      navigate(`/channels/${item.serverId}/${item.channelId}?m=${item.messageId}`);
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
