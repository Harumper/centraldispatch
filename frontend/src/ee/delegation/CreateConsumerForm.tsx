// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** Lot UI-4a — a new certificate consumer: a name, a perimeter of CD domains, where its key lives; its secret comes back ONCE. */
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { certConsumersApi, type ConsumerSecret } from './delegationApi';
import { getApiErrorMessage } from '../../lib/apiError';
import DomainPicker from './DomainPicker';

const input = 'w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500';
const empty = { name: '', domainIds: [] as string[], custody: 'ISOLATED' as 'ISOLATED' | 'CENTRAL' };

export default function CreateConsumerForm({ domains, onCreated }: { domains: Array<{ id: string; name: string }>; onCreated: (s: ConsumerSecret) => void }) {
  const { t } = useTranslation('delegation');
  const qc = useQueryClient();
  const [formData, setFormData] = useState(empty);
  const resetForm = () => setFormData(empty);
  const create = useMutation({
    mutationFn: () => certConsumersApi.create(formData),
    onSuccess: (r) => { onCreated({ username: r.username, password: r.password }); resetForm(); qc.invalidateQueries({ queryKey: ['cert-consumers'] }); },
    onError: (e) => toast.error(getApiErrorMessage(e, t('consumers.failed'))),
  });
  return (
    <form className="p-4 rounded-lg bg-surface-tertiary space-y-3" data-testid="create-consumer" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
      <label className="block text-sm text-content-secondary" htmlFor="consumer-name">{t('consumers.name')}</label>
      <input id="consumer-name" className={input} value={formData.name} onChange={(e) => setFormData((f) => ({ ...f, name: e.target.value }))} />
      <p className="text-sm text-content-secondary">{t('consumers.perimeter')}</p>
      <DomainPicker domains={domains} value={formData.domainIds} onChange={(ids) => setFormData((f) => ({ ...f, domainIds: ids }))} />
      <label className="block text-sm text-content-secondary" htmlFor="consumer-custody">{t('consumers.custodyLabel')}</label>
      <select id="consumer-custody" className={input} value={formData.custody} onChange={(e) => setFormData((f) => ({ ...f, custody: e.target.value as 'ISOLATED' | 'CENTRAL' }))}>
        <option value="ISOLATED">{t('consumers.custody.ISOLATED')}</option><option value="CENTRAL">{t('consumers.custody.CENTRAL')}</option>
      </select>
      <button type="submit" disabled={!formData.name.trim() || !formData.domainIds.length || create.isPending}
        className="px-4 py-2 bg-primary-700 rounded-lg hover:bg-primary-800 transition-colors text-white disabled:opacity-50">{t('consumers.create')}</button>
    </form>
  );
}
