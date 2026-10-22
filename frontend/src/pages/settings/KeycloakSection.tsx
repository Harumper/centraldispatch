// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery, useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { CheckCircleIcon, ExclamationTriangleIcon, XCircleIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { useAuthStore } from '../../stores/authStore';
import { authApi } from '../../services/api';
import { keycloakAdminApi, type KeycloakCheck } from '../../services/keycloakAdmin';
import KeycloakGuide from './KeycloakGuide';
import SettingsSection from '../../components/settings/SettingsSection';
import { BTN_PRIMARY } from '../../lib/ui';

const STATUS_STYLE = {
  ok: { Icon: CheckCircleIcon, cls: 'text-success' },
  warning: { Icon: ExclamationTriangleIcon, cls: 'text-warning' },
  fail: { Icon: XCircleIcon, cls: 'text-danger' },
} as const;

function CheckRow({ check }: { check: KeycloakCheck }) {
  const { t } = useTranslation(['settings']);
  const { Icon, cls } = STATUS_STYLE[check.status];
  return (
    <li className="flex items-start gap-2.5 py-2" data-testid={`kc-check-${check.id}`} data-status={check.status}>
      <Icon className={`h-5 w-5 shrink-0 ${cls}`} aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-sm text-content-primary">{t(`settings:keycloak.checks.${check.id}`)}</p>
        <p className="text-xs text-content-muted break-words">{check.detail}</p>
        {check.value && <code className="block mt-1 text-xs text-content-secondary break-all">{check.value}</code>}
      </div>
    </li>
  );
}

/**
 * Admin "Authentication / Keycloak" section: current state (flag + really usable, K1), an
 * ON-DEMAND diagnostic (K2 — nothing calls Keycloak when the page opens), and the prefilled
 * guide. When Keycloak is off, the same guide is the "add SSO later" path: fill .env,
 * restart, then test here — the app never edits .env.
 * Settings socle: its own view (Access › SSO), a SettingsSection; the guide folds once Keycloak is usable.
 */
export default function KeycloakSection() {
  const { t } = useTranslation(['settings']);
  const isAdmin = useAuthStore((s) => s.user?.role === 'ADMIN');
  // Local reads only: the config values (no Keycloak call) and the K1 providers verdict.
  const config = useQuery({ queryKey: ['keycloak-config'], queryFn: keycloakAdminApi.config, enabled: isAdmin });
  const providers = useQuery({ queryKey: ['auth-providers'], queryFn: authApi.providers, enabled: isAdmin, staleTime: 60_000 });
  const diagnose = useMutation({
    mutationFn: keycloakAdminApi.diagnose,
    onError: () => toast.error(t('settings:keycloak.testFailed')),
  });
  if (!isAdmin) return <SettingsSection title={t('settings:keycloak.title')} testId="keycloak-admin-only"><p className="text-sm text-content-muted">{t('settings:adminOnly')}</p></SettingsSection>;
  if (!config.data) return <p className="text-sm text-content-muted">{t('common:loading')}</p>;

  const enabled = config.data.enabled;
  const usable = providers.data?.keycloak === true;
  const badge = !enabled
    ? { text: t('settings:keycloak.status.disabled'), cls: 'badge-neutral' }
    : usable
      ? { text: t('settings:keycloak.status.usable'), cls: 'badge-success' }
      : { text: t('settings:keycloak.status.unavailable'), cls: 'badge-warning' };

  return (
    <SettingsSection title={t('settings:keycloak.title')} help={t(enabled ? 'settings:keycloak.introEnabled' : 'settings:keycloak.introDisabled')} testId="keycloak"
      actions={<span className={`text-xs px-2 py-0.5 rounded ${badge.cls}`} data-testid="keycloak-status">{badge.text}</span>}>
      <div>
        <button type="button" onClick={() => diagnose.mutate()} disabled={diagnose.isPending} className={`${BTN_PRIMARY} text-sm inline-flex items-center gap-2`}>
          <ArrowPathIcon className={`h-4 w-4 ${diagnose.isPending ? 'animate-spin' : ''}`} />
          {diagnose.isPending ? t('settings:keycloak.testing') : t('settings:keycloak.test')}
        </button>
        {diagnose.data && (
          <ul className="mt-3 divide-y divide-border rounded-lg border border-border px-4" data-testid="keycloak-results">
            {diagnose.data.checks.map((c) => <CheckRow key={c.id} check={c} />)}
          </ul>
        )}
      </div>
      {/* The setup guide: open while Keycloak is not usable, folded once it is */}
      <details open={!usable} className="rounded-lg border border-border" data-testid="keycloak-guide-fold">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-content-secondary hover:text-content-primary">{t('settings:keycloak.guideToggle')}</summary>
        <div className="px-4 pb-4"><KeycloakGuide config={config.data} /></div>
      </details>
    </SettingsSection>
  );
}
