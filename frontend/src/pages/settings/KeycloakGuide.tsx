// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { ClipboardDocumentIcon } from '@heroicons/react/24/outline';
import type { KeycloakGuideConfig } from '../../services/keycloakAdmin';

/** One copyable value of the guide: label, exact value, copy button. */
function CopyField({ label, value, highlight = false, testId }: { label: string; value: string; highlight?: boolean; testId: string }) {
  const { t } = useTranslation(['settings']);
  const copy = () => {
    navigator.clipboard.writeText(value);
    toast.success(t('settings:keycloak.copied'));
  };
  return (
    <div className={`flex items-center gap-2 rounded-lg px-3 py-2 ${highlight ? 'bg-primary-500/10 border border-primary-500/40' : 'bg-surface-tertiary'}`} data-testid={testId}>
      <span className="text-xs text-content-muted whitespace-nowrap">{label}</span>
      <code className="flex-1 text-xs text-content-primary break-all">{value}</code>
      <button type="button" onClick={copy} className="shrink-0 text-content-muted hover:text-content-primary" aria-label={`${t('settings:keycloak.copy')} ${label}`}>
        <ClipboardDocumentIcon className="h-4 w-4" />
      </button>
    </div>
  );
}

/**
 * The prefilled setup guide: Keycloak console steps and the .env block, with the app's
 * known values injected (the EXACT redirect URI above all — the callback pitfall). The
 * app guides and tests; it never edits .env. The secret is never shown.
 */
export default function KeycloakGuide({ config }: { config: KeycloakGuideConfig }) {
  const { t } = useTranslation(['settings']);
  const kc = (k: string, p?: Record<string, string>) => t(`settings:keycloak.guide.${k}`, p ?? {});
  const envBlock = [
    'KEYCLOAK_ENABLED=true',
    `KEYCLOAK_URL=${config.url ?? 'https://keycloak.example.com'}`,
    `KEYCLOAK_REALM=${config.realm ?? 'your-realm'}`,
    `KEYCLOAK_CLIENT_ID=${config.clientId ?? 'centraldispatch'}`,
    `KEYCLOAK_CLIENT_SECRET=${kc('envSecretPlaceholder')}`,
    'LOCAL_AUTH_ENABLED=true',
  ].join('\n');
  const copyEnv = () => {
    navigator.clipboard.writeText(envBlock);
    toast.success(t('settings:keycloak.copied'));
  };

  return (
    <div className="space-y-5" data-testid="keycloak-guide">
      <div>
        <h4 className="text-sm font-medium text-content-primary mb-2">{kc('kcTitle')}</h4>
        <ol className="list-decimal ml-5 space-y-2 text-sm text-content-secondary">
          <li>{kc('stepClient', { clientId: config.clientId ?? 'centraldispatch' })}
            <div className="mt-1.5"><CopyField label="Client ID" value={config.clientId ?? 'centraldispatch'} testId="copy-client-id" /></div>
          </li>
          <li>{kc('stepAuth')}</li>
          <li>{kc('stepFlows')}</li>
          <li><span className="text-content-primary font-medium">{kc('stepRedirect')}</span> {kc('stepRedirectWhy')}
            <div className="mt-1.5"><CopyField label={kc('redirectLabel')} value={config.redirectUri} highlight testId="copy-redirect-uri" /></div>
            <p className="text-xs text-content-muted mt-1">{kc('redirectSource', { source: config.redirectUriSource })}</p>
          </li>
          <li>{kc('stepOrigins')}
            <div className="mt-1.5 space-y-1.5">
              <CopyField label={kc('originsLabel')} value={config.webOrigin} testId="copy-web-origin" />
              <CopyField label={kc('rootLabel')} value={config.frontendUrl} testId="copy-root-url" />
            </div>
          </li>
          <li>{kc('stepSecret')}</li>
          <li>{kc('stepVerifyEmail')}</li>
        </ol>
      </div>
      <div>
        <div className="flex items-center justify-between mb-2">
          <h4 className="text-sm font-medium text-content-primary">{kc('envTitle')}</h4>
          <button type="button" onClick={copyEnv}
            className="flex items-center gap-1.5 text-xs text-content-muted hover:text-content-primary">
            <ClipboardDocumentIcon className="h-4 w-4" /> {t('settings:keycloak.copy')}
          </button>
        </div>
        <pre className="bg-surface-tertiary rounded-lg px-4 py-3 text-xs text-content-primary overflow-x-auto" data-testid="keycloak-env-block">{envBlock}</pre>
        <p className="text-xs text-amber-300 mt-2">{kc('envRestart')}</p>
      </div>
    </div>
  );
}
