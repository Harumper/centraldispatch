// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { authApi } from '../../services/api';
import { loginErrorMessage, type LoginErrorMessage } from './loginErrors';

const inputClass = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';

interface Props { onSuccess: () => Promise<void> | void }

/** Email + password form against POST /api/auth/login/local. Errors are shown inline, never as toasts. */
export default function LocalLoginForm({ onSuccess }: Props) {
  const { t } = useTranslation(['auth']);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<LoginErrorMessage | null>(null);

  const login = useMutation({
    mutationFn: () => authApi.loginLocal(email.trim(), password),
    onSuccess: async () => { setPassword(''); await onSuccess(); },
    onError: (err: unknown) => { setPassword(''); setError(loginErrorMessage(err)); },
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (login.isPending) return;
    setError(null);
    login.mutate();
  };

  return (
    <form onSubmit={submit} className="space-y-4" aria-label={t('auth:signIn')}>
      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />
          <span>{t(error.key, error.params)}</span>
        </div>
      )}
      <div>
        <label htmlFor="login-email" className="block text-sm text-content-secondary mb-1">{t('auth:email')}</label>
        <input id="login-email" type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="username" className={inputClass} />
      </div>
      <div>
        <label htmlFor="login-password" className="block text-sm text-content-secondary mb-1">{t('auth:password')}</label>
        <input id="login-password" type="password" value={password} onChange={e => setPassword(e.target.value)} required autoComplete="current-password" className={inputClass} />
      </div>
      <button type="submit" disabled={login.isPending}
        className="w-full px-4 py-2.5 bg-primary-600 hover:bg-primary-700 text-white font-medium rounded-lg transition-colors disabled:opacity-50">
        {login.isPending ? t('auth:signingIn') : t('auth:signIn')}
      </button>
    </form>
  );
}
