// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot UI-4a — the DNS-01 broker's clients and its refusals outside a perimeter. Reserved to an administrator; a secret
 * is shown once, never again. Lot IA-3a — the « DNS-01 broker clients » section of the TLS page's « Machine identities »
 * tab (its own Pro module, client delegation): ONLY the broker's real clients — a certificate agent (an identity WITH a
 * backend) is listed in the agents' section only, never twice.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { FingerPrintIcon } from '@heroicons/react/24/outline';
import { certConsumersApi, type ConsumerSecret } from './delegationApi';
import { domainApi } from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import { formatDateTime } from '../../utils/formatDate';
import ConsumerRow from './ConsumerRow';
import { consumerKind } from './consumerKind';
import CreateConsumerForm from './CreateConsumerForm';
import SecretOnce from './SecretOnce';

export default function CertConsumersSection() {
  const { t } = useTranslation('delegation');
  const isAdmin = useAuthStore((s) => s.isAdmin());
  const [secret, setSecret] = useState<ConsumerSecret | null>(null);
  const [creating, setCreating] = useState(false);
  const { data: all } = useQuery({ queryKey: ['cert-consumers'], queryFn: certConsumersApi.list, enabled: isAdmin });
  const consumers = all?.filter((c) => consumerKind(c) !== 'AGENT'); // D1: an agent lives in the agents' section only
  const { data: refusals } = useQuery({ queryKey: ['cert-consumers', 'refusals'], queryFn: certConsumersApi.refusals, enabled: isAdmin, refetchInterval: 60_000 });
  const { data: domains } = useQuery({ queryKey: ['domains', 'names'], queryFn: () => domainApi.getDomains().then((r) => (r.data as Array<{ id: string; name: string }>).map((d) => ({ id: d.id, name: d.name }))), enabled: isAdmin });
  return (
    <section data-testid="cert-consumers">
      <h2 className="text-lg font-semibold text-content-primary mb-2 flex items-center gap-2"><FingerPrintIcon className="h-5 w-5 text-accent" />{t('consumers.title')}</h2>
      <p className="text-sm text-content-muted mb-4">{t('consumers.help')}</p>
      {!isAdmin && <p className="text-sm text-warning" data-testid="consumers-admin-only">{t('consumers.adminOnly')}</p>}
      {isAdmin && (
        <div className="space-y-4">
          {secret && <SecretOnce secret={secret} onDone={() => setSecret(null)} />}
          <button type="button" className="px-3 py-2 text-sm bg-surface-tertiary text-content-primary rounded-lg" aria-expanded={creating} onClick={() => setCreating((v) => !v)}>{t('consumers.new')}</button>
          {creating && <CreateConsumerForm domains={domains ?? []} onCreated={(s) => { setSecret(s); setCreating(false); }} />}
          {consumers && consumers.length === 0 && <p className="text-sm text-content-muted">{t('consumers.none')}</p>}
          <ul className="divide-y divide-border">{(consumers ?? []).map((c) => <ConsumerRow key={c.id} c={c} domains={domains ?? []} onSecret={setSecret} />)}</ul>
          <div>
            <h3 className="text-sm font-medium text-content-secondary mb-2">{t('consumers.refusals')}</h3>
            {!refusals?.length && <p className="text-xs text-content-muted">{t('consumers.noRefusal')}</p>}
            <ul className="space-y-1 text-xs" data-testid="broker-refusals">
              {(refusals ?? []).slice(0, 20).map((r) => (
                <li key={r.id} className="break-all"><span className="text-content-muted">{formatDateTime(r.createdAt)}</span> <span className="text-content-primary">{r.resourceName ?? r.resourceId}</span> <span className="text-danger">{r.message}</span></li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
