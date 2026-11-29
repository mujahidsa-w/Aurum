import { useEffect, useState } from 'react';
import { ServerIcon } from '../components/Avatar';
import { Button, Spinner } from '../components/ui';
import { joinServer, resolveInvite } from '../data/api';
import { useMyServerIds } from '../data/hooks';
import { useSession } from '../data/session';
import type { Server } from '../data/types';
import { useT } from '../lib/i18n';
import { navigate } from '../lib/router';
import { AuthFrame } from './Auth';

export function InvitePage({ code }: { code: string }) {
  const t = useT();
  const s = useSession();
  const mine = useMyServerIds();
  const [state, setState] = useState<{ server: Server } | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (s.phase !== 'ready') return;
    resolveInvite(code)
      .then((r) => setState(r))
      .catch(() => setState(null));
  }, [code, s.phase]);

  if (s.phase === 'loading') {
    return (
      <AuthFrame>
        <Spinner />
      </AuthFrame>
    );
  }
  if (s.phase === 'signedOut') {
    const next = encodeURIComponent(`/invite/${code}`);
    return (
      <AuthFrame>
        <h1 className="auth-title">{t('inv.loginFirst')}</h1>
        <div className="stack">
          <Button block size="lg" onClick={() => navigate(`/login?next=${next}`)}>
            {t('auth.login')}
          </Button>
          <Button block size="lg" variant="secondary" onClick={() => navigate(`/register?next=${next}`)}>
            {t('auth.register')}
          </Button>
        </div>
      </AuthFrame>
    );
  }
  if (state === undefined) {
    return (
      <AuthFrame>
        <Spinner />
      </AuthFrame>
    );
  }
  if (state === null) {
    return (
      <AuthFrame>
        <h1 className="auth-title">{t('inv.invalid')}</h1>
        <p className="auth-sub">{t('inv.invalidSub')}</p>
        <Button block size="lg" onClick={() => navigate('/channels/@me')}>
          {t('sv.goHome')}
        </Button>
      </AuthFrame>
    );
  }
  const { server } = state;
  const already = (mine ?? []).includes(server.id);
  return (
    <AuthFrame>
      <div className="invite-card">
        <ServerIcon name={server.name} icon={server.icon} id={server.id} size={80} />
        <p className="auth-sub">{t('inv.title')}</p>
        <h1 className="auth-title" dir="auto">
          {server.name}
        </h1>
        <p className="invite-count">{t('sv.memberCount', { n: server.memberCount })}</p>
        {server.description ? (
          <p className="invite-desc" dir="auto">
            {server.description}
          </p>
        ) : null}
        {err ? <p className="form-error">{err}</p> : null}
        <Button
          block
          size="lg"
          loading={busy}
          onClick={async () => {
            if (already) return navigate(`/channels/${server.id}`);
            setBusy(true);
            setErr(null);
            try {
              await joinServer(server.id, code);
              navigate(`/channels/${server.id}`);
            } catch (e) {
              setErr((e as { code?: string }).code?.includes('permission') ? t('inv.banned') : t('c.error'));
            } finally {
              setBusy(false);
            }
          }}
        >
          {already ? t('inv.open') : t('inv.accept')}
        </Button>
      </div>
    </AuthFrame>
  );
}
