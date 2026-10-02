// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import toast from 'react-hot-toast';
import { authApi } from '../../services/api';

const inputClass = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-amber-500/50';

interface Props { onSuccess: () => Promise<void> | void; onBack: () => void }

/** Break-glass login (emergency account enabled by CLI), unchanged behaviour behind the shared API client. */
export default function EmergencyLoginForm({ onSuccess, onBack }: Props) {
  const { t } = useTranslation(['auth']);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const login = useMutation({
    mutationFn: () => authApi.emergencyLogin(email.trim(), password),
    onSuccess: async () => { toast.success(t('auth:emergency.granted')); await onSuccess(); },
    onError: (err: { response?: { data?: { error?: string } } }) => {
      setPassword('');
      toast.error(err.response ? (err.response.data?.error || t('auth:emergency.failed')) : t('auth:emergency.connectionFailed'));
    },
  });

  return (
    <>
      <div className="flex items-center gap-2 mb-4">
        <ExclamationTriangleIcon className="h-5 w-5 text-amber-400" />
        <h2 className="text-lg font-semibold text-amber-400">{t('auth:emergency.title')}</h2>
      </div>
      <p className="text-xs text-content-muted mb-4">{t('auth:emergency.hint')}</p>
      <form onSubmit={(e) => { e.preventDefault(); if (!login.isPending) login.mutate(); }} className="space-y-4">
        <div>
          <label htmlFor="emergency-email" className="block text-sm text-content-secondary mb-1">{t('auth:email')}</label>
          <input id="emergency-email" type="email" value={email} onChange={e => setEmail(e.target.value)} required placeholder="emergency@centraldispatch.local" className={inputClass} />
        </div>
        <div>
          <label htmlFor="emergency-password" className="block text-sm text-content-secondary mb-1">{t('auth:password')}</label>
          <input id="emergency-password" type="password" value={password} onChange={e => setPassword(e.target.value)} required className={inputClass} />
        </div>
        <button type="submit" disabled={login.isPending}
          className="w-full px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-medium rounded-lg transition-colors disabled:opacity-50">
          {login.isPending ? t('auth:signingIn') : t('auth:emergency.submit')}
        </button>
      </form>
      <div className="mt-4 text-center">
        <button type="button" onClick={onBack} className="text-xs text-content-muted hover:text-content-primary">{t('auth:emergency.back')}</button>
      </div>
    </>
  );
}
