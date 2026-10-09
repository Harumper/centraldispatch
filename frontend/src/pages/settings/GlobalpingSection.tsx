// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Admin Globalping section (G2): opt-in world latency for the canvas Internet popover.
 * Third-party service, off by default, PUBLIC target required; the token is write-only
 * (stored encrypted by G1, the API only ever reports its presence).
 */
import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { GlobeAltIcon } from '@heroicons/react/24/outline';
import { settingsApi } from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import { INPUT_CLASS, BTN_PRIMARY } from '../../lib/ui';
import type { AppSettings } from '../../types/models';

export default function GlobalpingSection() {
  const { t } = useTranslation(['settings', 'common']);
  const isAdmin = useAuthStore((s) => s.user?.role === 'ADMIN');
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(false);
  const [target, setTarget] = useState('');
  const [token, setToken] = useState(''); // write-only: empty = leave unchanged
  const [mode, setMode] = useState<'HTTP' | 'PING'>('HTTP');

  const { data: settings } = useQuery<AppSettings>({
    queryKey: ['app-settings'],
    queryFn: () => settingsApi.getSettings().then((r) => r.data),
    enabled: isAdmin,
  });
  useEffect(() => {
    if (settings) { setEnabled(!!settings.globalpingEnabled); setTarget(settings.globalpingTarget ?? ''); setMode(settings.globalpingMode ?? 'HTTP'); }
  }, [settings]);

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => settingsApi.updateSettings(body),
    onSuccess: () => {
      toast.success(t('settings:globalping.saved'));
      setToken('');
      queryClient.invalidateQueries({ queryKey: ['app-settings'] });
    },
    onError: (err: { response?: { data?: { error?: string } } }) => toast.error(err.response?.data?.error || t('common:errors.saveFailed')),
  });
  if (!isAdmin) return null;

  const submit = () => save.mutate({
    globalpingEnabled: enabled,
    globalpingTarget: target.trim(),
    globalpingMode: mode,
    ...(token.trim() ? { globalpingToken: token.trim() } : {}),
  });

  return (
    <div>
      <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4 flex items-center gap-2">
        <GlobeAltIcon className="h-4 w-4" /> {t('settings:globalping.title')}
      </h3>
      <div className="bg-surface-secondary border border-border rounded-xl p-5 space-y-4">
        <p className="text-xs text-content-muted">{t('settings:globalping.intro')}</p>
        <label className="flex items-start gap-2 cursor-pointer">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)}
            className="mt-0.5 rounded bg-surface-tertiary border-border-secondary text-primary-500" />
          <span className="text-sm text-content-primary">{t('settings:globalping.enable')}</span>
        </label>
        <div>
          <label htmlFor="gp-target" className="block text-xs text-content-secondary mb-1">{t('settings:globalping.target')}</label>
          <input id="gp-target" type="text" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="app.example.com" className={INPUT_CLASS} />
          <p className="text-xs text-content-muted mt-1">{t('settings:globalping.targetHint')}</p>
        </div>
        <div>
          <label htmlFor="gp-mode" className="block text-xs text-content-secondary mb-1">{t('settings:globalping.mode')}</label>
          <select id="gp-mode" value={mode} onChange={(e) => setMode(e.target.value as 'HTTP' | 'PING')} className={INPUT_CLASS}>
            <option value="HTTP">{t('settings:globalping.modeHttp')}</option>
            <option value="PING">{t('settings:globalping.modePing')}</option>
          </select>
          <p className="text-xs text-content-muted mt-1">{t('settings:globalping.modeHint')}</p>
        </div>
        <div>
          <label htmlFor="gp-token" className="block text-xs text-content-secondary mb-1">{t('settings:globalping.token')}</label>
          <input id="gp-token" type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" className={INPUT_CLASS} />
          <p className="text-xs text-content-muted mt-1">
            {t('settings:globalping.tokenHint')}
            {settings?.globalpingTokenSet && <>
              {' '}<span className="text-emerald-300" data-testid="gp-token-set">{t('settings:globalping.tokenSet')}</span>
              {' '}<button type="button" onClick={() => save.mutate({ globalpingToken: '' })} className="text-amber-300 hover:text-amber-200 underline">{t('settings:globalping.tokenClear')}</button>
            </>}
          </p>
        </div>
        <div className="flex justify-end">
          <button type="button" onClick={submit} disabled={save.isPending} className={BTN_PRIMARY}>
            {save.isPending ? t('common:saving') : t('common:save')}
          </button>
        </div>
      </div>
    </div>
  );
}
