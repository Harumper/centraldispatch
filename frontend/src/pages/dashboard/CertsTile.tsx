// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas Lot 4: dashboard tile for the scheduled certificate sweep. Rendered only once
 * at least one domain has been probed (no noise before the first run). Counts valid /
 * expiring / issues (default cert, staging, probe error) and lists the alerting domains,
 * each linking to its Certificate tab. Lot UI-1: the tile's header opens the Certificates view.
 * Lot UI-2a: renewals failing at the cert-manager are flagged first (they are not in the probe).
 */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import type { AxiosResponse } from 'axios';
import { domainApi, certManagerApi } from '../../services/api';
import type { Domain, CertCheckStatus } from '../../types/models';
import { certDaysLeft } from '../../lib/nodeState';

const ISSUES: ReadonlySet<CertCheckStatus> = new Set<CertCheckStatus>(['DEFAULT_CERT', 'STAGING', 'ERROR']);

export default function CertsTile() {
  const { t } = useTranslation(['dashboard']);
  const { data: domains } = useQuery<Domain[]>({
    queryKey: ['domains'],
    queryFn: () => domainApi.getDomains().then((r: AxiosResponse) => r.data),
  });
  const { data: cm } = useQuery({ queryKey: ['cert-manager'], queryFn: certManagerApi.getStatus });
  const failing = cm?.state?.summary?.failing.length ?? 0;
  const le = (domains ?? []).filter(d => d.certificateType === 'LETSENCRYPT');
  const probed = le.filter(d => d.certCheckStatus);
  if (probed.length === 0 && failing === 0) return null;

  const ok = probed.filter(d => d.certCheckStatus === 'OK').length;
  const expiring = probed.filter(d => d.certCheckStatus === 'EXPIRING');
  const issues = probed.filter(d => d.certCheckStatus && ISSUES.has(d.certCheckStatus));
  const alerts = [...issues, ...expiring];
  const unchecked = le.length - probed.length;
  const label = (d: Domain) => {
    if (d.certCheckStatus === 'EXPIRING') { const days = certDaysLeft(d.certNotAfter); return days !== null && days < 0 ? t('dashboard:certs.EXPIRED') : t('dashboard:certs.EXPIRING', { days: days ?? '?' }); }
    return t(`dashboard:certs.${d.certCheckStatus}`);
  };

  return (
    <section aria-label={t('dashboard:certs.title')} className="bg-surface-secondary rounded-xl p-6 border border-border mb-8">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-green-500/20 rounded-lg"><ShieldCheckIcon className="h-5 w-5 text-green-400" /></div>
          <h2 className="text-lg font-semibold text-content-primary">{t('dashboard:certs.title')}</h2>
        </div>
        <Link to="/certificates" className="text-primary-400 hover:text-primary-300 text-sm">{t('dashboard:certs.viewCertificates')}</Link>
      </div>
      {failing > 0 && (
        <Link to="/certificates?state=FAILING" className="block mb-4 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-300 hover:bg-red-500/20" data-testid="certs-failing">
          {t('dashboard:certs.renewalFailing', { count: failing })}
        </Link>
      )}
      <div className="grid grid-cols-3 gap-4 text-center">
        <div><p className="text-2xl font-bold text-green-400">{ok}</p><p className="text-xs text-content-secondary">{t('dashboard:certs.ok')}</p></div>
        <div><p className={`text-2xl font-bold ${expiring.length > 0 ? 'text-amber-400' : 'text-content-primary'}`}>{expiring.length}</p><p className="text-xs text-content-secondary">{t('dashboard:certs.expiring')}</p></div>
        <div><p className={`text-2xl font-bold ${issues.length > 0 ? 'text-red-400' : 'text-content-primary'}`}>{issues.length}</p><p className="text-xs text-content-secondary">{t('dashboard:certs.issues')}</p></div>
      </div>
      {unchecked > 0 && <p className="text-xs text-content-muted mt-3 text-center">{t('dashboard:certs.unchecked', { count: unchecked })}</p>}
      {alerts.length > 0 && (
        <ul className="mt-4 space-y-1">
          {alerts.map(d => (
            <li key={d.id} className="flex items-center justify-between text-sm">
              <Link to={`/domains/${d.id}?tab=certificate`} className="text-content-primary hover:text-primary-300" title={t('dashboard:certs.openCertificate')}>{d.name}</Link>
              <span className={`text-xs px-2 py-0.5 rounded ${d.certCheckStatus === 'EXPIRING' ? 'bg-amber-500/20 text-amber-300' : d.certCheckStatus === 'ERROR' ? 'bg-gray-500/20 text-gray-300' : 'bg-red-500/20 text-red-300'}`}>{label(d)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
