// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings › Certificates — an EXPLICIT entry instead of a silent redirect out of the settings: the certificates are
 * managed in the TLS / SSL page (one page per subject); this says so and links there, view by view. The DNS
 * credentials pages stay under /settings/certificates/dns-credentials.
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRightIcon } from '@heroicons/react/24/outline';
import { useFeatures } from '../../hooks/useFeatures';
import { subsectionLabelKey, tlsSettingsPath, visibleTlsSettingsViews } from '../../lib/settingsSections';
import { DNS_CREDENTIALS_PATH } from '../../lib/dnsCredentialsPaths';
import SettingsSection from '../../components/settings/SettingsSection';

export default function CertificatesPointer() {
  const { t } = useTranslation(['settings']);
  const features = useFeatures();
  return (
    <SettingsSection title={t('settings:certificatesPointer.title')} help={t('settings:certificatesPointer.help')} testId="certificates-pointer"
      actions={<Link to={tlsSettingsPath(null)} className="inline-flex items-center gap-1.5 text-sm text-link hover:text-link-hover" data-testid="certificates-pointer-open">{t('settings:certificatesPointer.open')} <ArrowRightIcon className="h-4 w-4" /></Link>}>
      <ul className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(12rem,1fr))]">
        {visibleTlsSettingsViews(features).map((v) => (
          <li key={v.key}><Link to={tlsSettingsPath(v.key)} data-testid={`certificates-pointer-${v.key}`}
            className="block rounded-lg border border-border bg-surface-secondary px-3 py-2 text-sm text-content-primary hover:border-primary-500">{t(subsectionLabelKey('certificates', v))}</Link></li>
        ))}
      </ul>
      <p className="text-xs text-content-muted">{t('settings:certificatesPointer.dnsCredentials')}{' '}
        <Link to={DNS_CREDENTIALS_PATH} className="text-link hover:text-link-hover">{t('settings:certificatesPointer.dnsCredentialsLink')}</Link></p>
    </SettingsSection>
  );
}
