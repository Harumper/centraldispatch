// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { KeyIcon, LockOpenIcon, ClipboardDocumentIcon } from '@heroicons/react/24/outline';
import { usersApi, authApi } from '../../services/api';
import { formatDate } from '../../utils/formatDate';
import type { User } from '../../types/models';
import { copyText } from '../../lib/clipboard';

const INPUT = 'w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';
type ApiErr = { response?: { data?: { error?: string } } };

/** Admin-side password reset and lockout release for a user. The temporary password is shown exactly once. */
export default function UserSecurityPanel({ user, isSelf }: { user: User; isSelf: boolean }) {
  const { t } = useTranslation(['users', 'common']);
  const queryClient = useQueryClient();
  const [resetting, setResetting] = useState(false);
  const [custom, setCustom] = useState('');
  const [temporary, setTemporary] = useState<string | null>(null);
  const { data: providers } = useQuery({ queryKey: ['auth-providers'], queryFn: authApi.providers, staleTime: 60_000 });
  // Password controls (reset, unlock) only while password sign-in is enabled.
  const localOff = providers?.local === false;
  const hasLocal = user.hasLocalPassword === true;
  // SSO-only account: the same action sets an INITIAL password (the account becomes linked: SSO + local).
  const initial = !hasLocal && user.authProvider === 'sso';
  const canPassword = (hasLocal || initial) && !isSelf && !localOff;
  const locked = !!user.lockedUntil && new Date(user.lockedUntil) > new Date();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['users'] });

  const reset = useMutation({
    mutationFn: () => usersApi.resetPassword(user.id, custom.trim() || undefined),
    onSuccess: (r) => { toast.success(t('users:security.resetDone')); setTemporary(r.temporaryPassword ?? null); setResetting(false); setCustom(''); refresh(); },
    onError: (err: ApiErr) => toast.error(err.response?.data?.error || t('users:security.resetFailed')),
  });
  const unlock = useMutation({
    mutationFn: () => usersApi.unlock(user.id),
    onSuccess: () => { toast.success(t('users:security.unlocked')); refresh(); },
    onError: (err: ApiErr) => toast.error(err.response?.data?.error || t('users:security.unlockFailed')),
  });
  const copy = () => { if (temporary) void copyText(temporary, t('users:security.copied')); };

  return (
    <section className="bg-surface-secondary rounded-xl border border-border p-8 space-y-4" aria-label={t('users:security.title')}>
      <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('users:security.title')}</h3>
      <dl className="grid grid-cols-2 gap-5 text-sm">
        <div><dt className="text-content-secondary">{t('users:security.signIn')}</dt><dd className="text-content-primary mt-0.5" data-testid="auth-provider">{t(`users:security.provider.${user.authProvider ?? (hasLocal ? 'local' : 'sso')}`)}</dd></div>
        {user.ssoRole && user.ssoRole !== user.role && (
          <div className="col-span-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-amber-300" data-testid="roles-differ">
            {t('users:security.rolesDiffer', { sso: user.ssoRole, db: user.role })}
          </div>
        )}
        <div><dt className="text-content-secondary">{t('users:lockedUntil')}</dt><dd className={`mt-0.5 ${locked ? 'text-red-300' : 'text-content-primary'}`}>{locked ? formatDate(user.lockedUntil!) : t('users:security.notLocked')}</dd></div>
        {(user.failedLoginCount ?? 0) > 0 && <div><dt className="text-content-secondary">{t('users:failedLogins')}</dt><dd className="text-content-primary mt-0.5">{user.failedLoginCount}</dd></div>}
        {user.passwordChangedAt && <div><dt className="text-content-secondary">{t('users:security.passwordChangedAt')}</dt><dd className="text-content-primary mt-0.5">{formatDate(user.passwordChangedAt)}</dd></div>}
        {user.mustChangePassword && <div className="col-span-2 text-amber-300">{t('users:security.mustChange')}</div>}
      </dl>

      {temporary && (
        <div role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 space-y-2">
          <p className="text-xs text-amber-300">{t('users:security.temporaryPassword')} — {t('users:security.shownOnce')}</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 font-mono text-content-primary bg-surface-tertiary rounded px-3 py-2 break-all" data-testid="temporary-password">{temporary}</code>
            <button type="button" onClick={copy} className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary hover:bg-surface-primary inline-flex items-center gap-1 text-sm">
              <ClipboardDocumentIcon className="h-4 w-4" /> {t('users:security.copy')}
            </button>
          </div>
          <button type="button" onClick={() => setTemporary(null)} className="text-xs text-content-muted hover:text-content-primary">{t('users:security.done')}</button>
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        {localOff && (hasLocal || initial) && <p className="text-xs text-content-muted" data-testid="local-off-note">{t('users:access.localOffNote')}</p>}
        {locked && !localOff && (
          <button type="button" onClick={() => unlock.mutate()} disabled={unlock.isPending}
            className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white inline-flex items-center gap-2 disabled:opacity-50">
            <LockOpenIcon className="h-4 w-4" /> {t('users:security.unlock')}
          </button>
        )}
        {canPassword && !resetting && (
          <button type="button" onClick={() => setResetting(true)}
            className="px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg hover:bg-surface-primary transition-colors text-content-primary inline-flex items-center gap-2">
            <KeyIcon className="h-4 w-4" /> {t(initial ? 'users:security.setPassword' : 'users:security.resetPassword')}
          </button>
        )}
      </div>

      {resetting && (
        <form onSubmit={(e) => { e.preventDefault(); if (!reset.isPending) reset.mutate(); }} className="space-y-3 max-w-md" aria-label={t('users:security.resetPassword')}>
          <p className="text-xs text-content-muted">{t(initial ? 'users:security.setHint' : 'users:security.resetHint')}</p>
          <div>
            <label htmlFor="reset-custom" className="block text-xs text-content-secondary mb-1">{t('users:security.customPassword')}</label>
            <input id="reset-custom" type="text" value={custom} onChange={(e) => setCustom(e.target.value)} autoComplete="off" className={INPUT} />
          </div>
          <div className="flex gap-3">
            <button type="submit" disabled={reset.isPending} className="px-4 py-2 bg-red-600 rounded-lg hover:bg-red-700 transition-colors text-white disabled:opacity-50">{t(initial ? 'users:security.confirmSet' : 'users:security.confirmReset')}</button>
            <button type="button" onClick={() => { setResetting(false); setCustom(''); }} className="px-4 py-2 text-content-secondary hover:text-content-primary">{t('users:security.cancel')}</button>
          </div>
        </form>
      )}
    </section>
  );
}
