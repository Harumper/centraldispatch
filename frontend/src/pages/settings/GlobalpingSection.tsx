// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Admin Globalping section (G2): opt-in world latency for the canvas Internet popover.
 * Third-party service, off by default, PUBLIC target required; the token is write-only
 * (stored encrypted by G1, the API only ever reports its presence).
 * Settings socle: its own view (Monitoring › External probes), the label / control grid, ITS save bar — same payload.
 */
import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { settingsApi } from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import { INPUT_CLASS_FORM } from '../../lib/ui';
import SettingsSection from '../../components/settings/SettingsSection';
import FormGrid, { FormRow } from '../../components/settings/FormGrid';
import SaveBar from '../../components/settings/SaveBar';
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
  if (!isAdmin) return <SettingsSection title={t('settings:globalping.title')} testId="globalping-admin-only"><p className="text-sm text-content-muted">{t('settings:adminOnly')}</p></SettingsSection>;
  const load = () => { if (settings) { setEnabled(!!settings.globalpingEnabled); setTarget(settings.globalpingTarget ?? ''); setMode(settings.globalpingMode ?? 'HTTP'); setToken(''); } };
  const dirty = !!settings && (enabled !== !!settings.globalpingEnabled || target !== (settings.globalpingTarget ?? '') || mode !== (settings.globalpingMode ?? 'HTTP') || !!token.trim());

  const submit = () => save.mutate({
    globalpingEnabled: enabled,
    globalpingTarget: target.trim(),
    globalpingMode: mode,
    ...(token.trim() ? { globalpingToken: token.trim() } : {}),
  });

  return (
    <SettingsSection title={t('settings:globalping.title')} help={t('settings:globalping.intro')} testId="globalping">
      <FormGrid>
        <FormRow id="gp-enabled" label={t('settings:globalping.enable')}>
          <input id="gp-enabled" type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)}
            className="mt-2 h-4 w-4 rounded bg-surface-tertiary border-border-secondary text-primary-500" />
        </FormRow>
        <FormRow id="gp-target" label={t('settings:globalping.target')} hint={t('settings:globalping.targetHint')}>
          <input id="gp-target" type="text" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="app.example.com" className={INPUT_CLASS_FORM} />
        </FormRow>
        <FormRow id="gp-mode" label={t('settings:globalping.mode')} hint={t('settings:globalping.modeHint')}>
          <select id="gp-mode" value={mode} onChange={(e) => setMode(e.target.value as 'HTTP' | 'PING')} className={`${INPUT_CLASS_FORM} max-w-xs`}>
            <option value="HTTP">{t('settings:globalping.modeHttp')}</option>
            <option value="PING">{t('settings:globalping.modePing')}</option>
          </select>
        </FormRow>
        <FormRow id="gp-token" label={t('settings:globalping.token')}
          hint={<>{t('settings:globalping.tokenHint')}
            {settings?.globalpingTokenSet && <>
              {' '}<span className="text-xs px-2 py-0.5 rounded badge-success" data-testid="gp-token-set">{t('settings:globalping.tokenSet')}</span>
              {' '}<button type="button" onClick={() => save.mutate({ globalpingToken: '' })} className="text-warning hover:underline">{t('settings:globalping.tokenClear')}</button>
            </>}</>}>
          <input id="gp-token" type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" className={`${INPUT_CLASS_FORM} max-w-sm`} />
        </FormRow>
      </FormGrid>
      <SaveBar dirty={dirty} pending={save.isPending} onSave={submit} onReset={load} />
    </SettingsSection>
  );
}
