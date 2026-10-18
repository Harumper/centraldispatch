// SPDX-License-Identifier: AGPL-3.0-or-later
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowTopRightOnSquareIcon,
  LockClosedIcon,
  LockOpenIcon,
  GlobeAltIcon,
} from '@heroicons/react/24/outline';
import { certificateApi } from '../../services/api';
import type { Domain, Route } from '../../types';
import { tlsDomainPath } from '../../lib/tlsLinks';

interface RoutesTabProps {
  domain: Domain;
  domainRoutes: Route[];
}

interface LiveCertInfo {
  ok: boolean;
  daysRemaining?: number;
  error?: string;
  issuer?: string;
}

type TFn = (key: string, opts?: Record<string, unknown>) => string;

function certBadge(live: LiveCertInfo | undefined, hasTls: boolean, t: TFn) {
  if (!hasTls || !live) return null;
  if (!live.ok) {
    return { tone: 'badge-danger', label: t('domains:routes.certError'), title: live.error || t('domains:routes.unreachable') };
  }
  const d = live.daysRemaining ?? 0;
  if (d <= 0) return { tone: 'badge-danger', label: t('domains:routes.certExpired'), title: live.issuer };
  if (d <= 30) return { tone: 'badge-warning', label: t('domains:routes.certDaysLeft', { count: d }), title: live.issuer };
  return { tone: 'badge-success', label: t('domains:routes.certOk'), title: `${live.issuer} • ${t('domains:routes.certDaysLeft', { count: d })}` };
}

export default function RoutesTab({ domain, domainRoutes }: RoutesTabProps) {
  const { t } = useTranslation(['domains', 'common']);
  const navigate = useNavigate();

  // Same queryKey as CertificateTab → React Query dedupes the request.
  const { data: live } = useQuery<LiveCertInfo>({
    queryKey: ['domain-live-cert', domain.id],
    queryFn: () => certificateApi.getLiveCertificate(domain.id).then((r: { data: LiveCertInfo }) => r.data),
    enabled: !!domain.id,
    staleTime: 60_000,
    retry: false,
  });

  const getRouteBackendUrl = (route: Route): string => {
    const j = route.service?.backends?.[0];
    if (j) return `${j.protocol}://${j.backend?.host || '?'}:${j.port}`;
    return route.serviceUrl || t('domains:routes.noBackend');
  };

  const goToService = (serviceId: string) => {
    navigate(`/services/${serviceId}`);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-content-secondary">
          {t('domains:routes.count', { count: domainRoutes.length })}
        </p>
        <p className="text-xs text-content-muted">
          {t('domains:routes.editInServices')}
        </p>
      </div>

      {domainRoutes.length === 0 ? (
        <div className="text-center py-8">
          <GlobeAltIcon className="h-8 w-8 text-content-muted mx-auto mb-2" />
          <p className="text-content-muted">{t('domains:routes.none')}</p>
          <button
            onClick={() => navigate('/services?add=true')}
            className="mt-2 text-link hover:text-link-hover text-sm"
          >
            {t('domains:routes.createService')}
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {domainRoutes.map((route) => {
            const fullDomain = route.subdomain === '@' ? domain.name : `${route.subdomain}.${domain.name}`;
            return (
              <div
                key={route.id}
                className={`p-3 rounded-lg border ${
                  route.enabled
                    ? 'bg-surface-tertiary border-border/50'
                    : 'bg-surface-secondary/30 border-border/30 opacity-60'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm text-cyan-400 font-mono">{fullDomain}</span>
                    {route.pathPrefix && <span className="text-xs text-content-muted">{route.pathPrefix}</span>}
                    {route.type !== 'HTTP' && (
                      <span className={`text-xs px-1.5 py-0.5 rounded ${route.type === 'TCP' ? 'badge-info' : 'badge-warning'}`}>
                        {route.type}
                      </span>
                    )}
                    {route.tlsEnabled ? (
                      <LockClosedIcon className="h-3.5 w-3.5 text-green-400" title={t('domains:routes.tlsEnabled')} />
                    ) : (
                      <LockOpenIcon className="h-3.5 w-3.5 text-content-muted" title={t('domains:routes.noTls')} />
                    )}
                    {(() => {
                      const b = certBadge(live, !!route.tlsEnabled && route.enabled, t);
                      return b ? (
                        <Link to={tlsDomainPath(domain.id)} data-testid="route-cert-badge" className={`text-xs px-1.5 py-0.5 rounded ${b.tone} hover:opacity-80`} title={b.title}>{b.label}</Link>
                      ) : null;
                    })()}
                    {!route.enabled && (
                      <span className="text-xs px-1.5 py-0.5 rounded badge-danger">{t('domains:routes.disabledBadge')}</span>
                    )}
                  </div>
                  {route.service && (
                    <button
                      onClick={() => goToService(route.service!.id)}
                      className="flex items-center gap-1 text-xs text-link hover:text-link-hover px-2 py-1 rounded hover:bg-primary-500/10 transition-colors"
                      title={t('domains:routes.editInServices')}
                    >
                      <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />
                      {t('common:edit')}
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-1.5">
                  <span className="text-xs text-content-muted">&rarr;</span>
                  <span className="text-xs text-content-secondary font-mono">{getRouteBackendUrl(route)}</span>
                  {route.service && (
                    <span className="text-xs text-content-muted">({route.service.name})</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
