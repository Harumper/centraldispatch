// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot IA-3a — the « Machine identities » tab of the TLS page: the CORE shell of the certificate agents' section (agent
 * module, loaded on its own through eeLazy), shown when useIdentitySections says so (admin or operator + module + Pro
 * code). Lot R4: the DNS-01 broker's clients section is gone with the broker; a standby host is revoked from Système › HA
 * (lot R2). The core edition has no section — and no tab.
 */
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { eeLazy } from '../../eeModules';
import { useIdentitySections } from './useIdentitiesTab';

const AgentIdentities = eeLazy('agent', 'AgentIdentities');

export default function MachineIdentities() {
  const { t } = useTranslation('certificates');
  const sections = useIdentitySections();
  return (
    <div data-testid="identities-view">
      <p className="text-sm text-content-secondary mb-6" data-testid="identities-intro">{t('identities.subtitle')}</p>
      <div className="space-y-10">
        {sections.agents && <Suspense fallback={null}><AgentIdentities /></Suspense>}
      </div>
    </div>
  );
}
