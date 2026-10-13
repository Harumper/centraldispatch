// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { useAuthStore } from '../stores/authStore';
import { authApi } from '../services/api';
import { PASSWORD_CHANGE_PATH } from '../services/apiInterceptors';
import LocalLoginForm from './login/LocalLoginForm';
import EmergencyLoginForm from './login/EmergencyLoginForm';
import { callbackErrorKey, reasonKey } from './login/loginErrors';

function KeycloakIcon() {
  return (
    <svg className="h-5 w-5 mr-3" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z" />
    </svg>
  );
}

/**
 * Sign-in page. Asks GET /api/auth/providers which methods the server offers and shows
 * the password form (local), the Keycloak button, both, or a configuration notice.
 * The break-glass form stays reachable whatever the providers.
 */
export default function Login() {
  const { t } = useTranslation(['auth']);
  const { isAuthenticated, user, login, checkAuth } = useAuthStore();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const bannerKey = reasonKey(searchParams.get('reason')) ?? callbackErrorKey(searchParams.get('error'));
  const [showEmergency, setShowEmergency] = useState(false);

  const providers = useQuery({ queryKey: ['auth-providers'], queryFn: authApi.providers, retry: 1, staleTime: 60_000 });

  useEffect(() => { checkAuth(); }, [checkAuth]); // store action: stable identity, runs once
  // A temporary password (admin reset) must be changed first: land on the account tab.
  useEffect(() => { if (isAuthenticated) navigate(user?.mustChangePassword ? PASSWORD_CHANGE_PATH : '/'); }, [isAuthenticated, user, navigate]);

  const afterLogin = async () => {
    await checkAuth();
    navigate(useAuthStore.getState().user?.mustChangePassword ? PASSWORD_CHANGE_PATH : '/');
  };
  const local = providers.data?.local === true;
  const keycloak = providers.data?.keycloak === true; // really usable (flag + discovery), per K1
  const ssoUnavailable = providers.data?.keycloakUnavailable === true; // enabled but unreachable right now

  return (
    <div className="min-h-screen bg-surface-primary flex items-center justify-center px-4">
      <div className="max-w-md w-full">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-4">
            <img src="/assets/logo.png" alt="CentralDispatch" className="h-12 w-12 rounded" />
          </div>
          <h1 className="text-3xl font-bold text-content-primary mb-2">CentralDispatch</h1>
          <p className="text-content-secondary">{t('auth:tagline')}</p>
        </div>

        {bannerKey && (
          <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
            <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />
            <span>{t(bannerKey)}</span>
          </div>
        )}

        <div className="bg-surface-secondary rounded-xl p-8 border border-border">
          {showEmergency ? (
            <EmergencyLoginForm onSuccess={afterLogin} onBack={() => setShowEmergency(false)} />
          ) : (
            <>
              <h2 className="text-xl font-semibold text-content-primary mb-6 text-center">{t('auth:signInTitle')}</h2>
              {providers.isPending && <p className="text-sm text-content-muted text-center" role="status">{t('auth:loadingProviders')}</p>}
              {providers.isError && <p className="text-sm text-red-300 text-center" role="alert">{t('auth:providersUnavailable')}</p>}
              {providers.isSuccess && !local && !keycloak && !ssoUnavailable && (
                <p className="text-sm text-amber-300 text-center" role="alert">{t('auth:noProvider')}</p>
              )}
              {local && <LocalLoginForm onSuccess={afterLogin} />}
              {local && keycloak && (
                <div className="my-5 flex items-center gap-3 text-xs uppercase text-content-muted">
                  <span className="h-px flex-1 bg-border" /><span>{t('auth:or')}</span><span className="h-px flex-1 bg-border" />
                </div>
              )}
              {keycloak && (
                <button type="button" onClick={login}
                  className={`w-full flex items-center justify-center px-6 py-3 font-medium rounded-lg transition-colors ${local ? 'bg-surface-tertiary hover:bg-surface-primary text-content-primary border border-border-secondary' : 'bg-primary-600 hover:bg-primary-700 text-white'}`}>
                  <KeycloakIcon />{t('auth:keycloakButton')}
                </button>
              )}
              {ssoUnavailable && (
                <p className={`text-xs text-content-muted text-center ${local ? 'mt-5' : ''}`} role="status" data-testid="sso-unavailable">
                  {t('auth:ssoUnavailable')}
                </p>
              )}
              <div className="mt-6 text-center">
                <button type="button" onClick={() => setShowEmergency(true)} className="text-xs text-content-muted hover:text-amber-400 transition-colors">
                  {t('auth:emergency.link')}
                </button>
              </div>
            </>
          )}
        </div>

        <div className="mt-8 text-center text-sm text-content-muted"><p>{t('auth:version')}</p></div>
      </div>
    </div>
  );
}
