// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery, useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { CheckCircleIcon, ExclamationTriangleIcon, XCircleIcon, KeyIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { useAuthStore } from '../../stores/authStore';
import { authApi } from '../../services/api';
import { keycloakAdminApi, type KeycloakCheck } from '../../services/keycloakAdmin';
import KeycloakGuide from './KeycloakGuide';

const STATUS_STYLE = {
  ok: { Icon: CheckCircleIcon, cls: 'text-emerald-400' },
  warning: { Icon: ExclamationTriangleIcon, cls: 'text-amber-400' },
  fail: { Icon: XCircleIcon, cls: 'text-red-400' },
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
  if (!isAdmin || !config.data) return null;

  const enabled = config.data.enabled;
  const usable = providers.data?.keycloak === true;
  const badge = !enabled
    ? { text: t('settings:keycloak.status.disabled'), cls: 'bg-gray-500/20 text-gray-300' }
    : usable
      ? { text: t('settings:keycloak.status.usable'), cls: 'bg-emerald-500/20 text-emerald-300' }
      : { text: t('settings:keycloak.status.unavailable'), cls: 'bg-amber-500/20 text-amber-300' };

  return (
    <div>
      <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4 flex items-center gap-2">
        <KeyIcon className="h-4 w-4" /> {t('settings:keycloak.title')}
        <span className={`text-xs px-2 py-0.5 rounded normal-case tracking-normal ${badge.cls}`} data-testid="keycloak-status">{badge.text}</span>
      </h3>
      <div className="space-y-5">
        <p className="text-xs text-content-muted">{t(enabled ? 'settings:keycloak.introEnabled' : 'settings:keycloak.introDisabled')}</p>
        <div>
          <button type="button" onClick={() => diagnose.mutate()} disabled={diagnose.isPending}
            className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white text-sm flex items-center gap-2 disabled:opacity-50">
            <ArrowPathIcon className={`h-4 w-4 ${diagnose.isPending ? 'animate-spin' : ''}`} />
            {diagnose.isPending ? t('settings:keycloak.testing') : t('settings:keycloak.test')}
          </button>
          {diagnose.data && (
            <ul className="mt-3 divide-y divide-border rounded-lg border border-border px-4" data-testid="keycloak-results">
              {diagnose.data.checks.map((c) => <CheckRow key={c.id} check={c} />)}
            </ul>
          )}
        </div>
        <KeycloakGuide config={config.data} />
      </div>
    </div>
  );
}
