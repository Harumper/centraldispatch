// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation D4 — « My perimeter », the client's page: its containers, domains and services,
 * already filtered by the server. Read and the D3 operations only; nothing to create or delete.
 */
import { useTranslation } from 'react-i18next';
import ClientContainers from './ClientContainers';
import { ClientDomains, ClientServices } from './ClientServices';

export default function ClientPerimeter() {
  const { t } = useTranslation('delegation');
  return (
    <div className="p-4 sm:p-8 space-y-8 max-w-5xl" data-testid="client-perimeter">
      <div>
        <h1 className="text-2xl font-bold text-content-primary">{t('client.title')}</h1>
        <p className="text-sm text-content-secondary mt-1">{t('client.intro')}</p>
      </div>
      <section className="space-y-3"><h2 className="text-lg font-semibold text-content-primary">{t('client.containers')}</h2><ClientContainers /></section>
      <section className="space-y-3"><h2 className="text-lg font-semibold text-content-primary">{t('client.domains')}</h2><ClientDomains /></section>
      <section className="space-y-3"><h2 className="text-lg font-semibold text-content-primary">{t('client.services')}</h2><ClientServices /></section>
    </div>
  );
}
