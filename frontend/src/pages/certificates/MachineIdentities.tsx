// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot IA-3a — the « Machine identities » tab of the TLS page: the CORE shell of two distinct sections, each its own Pro
 * module loaded on its own (eeLazy): the certificate agents (agent module) and the DNS-01 broker's clients (client
 * delegation module). A section shows for an admin when its module is on and its Pro code present (useIdentitySections):
 * client delegation alone shows its section without the agent's code. The core edition has no section — and no tab.
 */
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { eeLazy } from '../../eeModules';
import { useIdentitySections } from './useIdentitiesTab';

const AgentIdentities = eeLazy('agent', 'AgentIdentities');
const BrokerClients = eeLazy('delegation', 'CertConsumersSection');

export default function MachineIdentities() {
  const { t } = useTranslation('certificates');
  const sections = useIdentitySections();
  return (
    <div data-testid="identities-view">
      {/* never an intro promising a section the page does not show */}
      <p className="text-sm text-content-secondary mb-6" data-testid="identities-intro">{t(sections.agents && sections.broker ? 'identities.subtitle' : sections.agents ? 'identities.subtitleAgents' : 'identities.subtitleBroker')}</p>
      <div className="space-y-10">
        {sections.agents && <Suspense fallback={null}><AgentIdentities /></Suspense>}
        {sections.broker && <section data-testid="broker-section"><Suspense fallback={null}><BrokerClients /></Suspense></section>}
      </div>
    </div>
  );
}
