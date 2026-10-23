// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { domainApi, ovhApi } from '../../services/api';
import { getApiErrorMessage } from '../../lib/apiError';
import type { Domain, OvhCredential } from '../../types';

/**
 * Lot 2 ACME — the per-domain OVH credential has ONE real use: the DynHost
 * `OVH_API` protocol (create/update the A record through the OVH API). It is
 * edited here, next to that protocol, and saved on the domain (PUT /domains/:id).
 * It has nothing to do with certificate emission (global hub credential).
 */
export default function DynHostOvhApiCredential({ domain }: { domain: Domain }) {
  const { t } = useTranslation(['domains', 'common']);
  const queryClient = useQueryClient();
  const [credentialId, setCredentialId] = useState(domain.dnsCredentialId || '');
  useEffect(() => { setCredentialId(domain.dnsCredentialId || ''); }, [domain.dnsCredentialId]);

  const { data: credentials } = useQuery<OvhCredential[]>({
    queryKey: ['ovh-credentials'],
    queryFn: () => ovhApi.getCredentials().then((res) => res.data),
  });

  const save = useMutation({
    mutationFn: () => domainApi.updateDomain(domain.id, { dnsCredentialId: credentialId || null }),
    onSuccess: () => {
      toast.success(t('domains:dynhostCredential.saved'));
      queryClient.invalidateQueries({ queryKey: ['domain', domain.id] });
      queryClient.invalidateQueries({ queryKey: ['domains'] });
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, t('domains:dynhostCredential.saveFailed'))),
  });

  const changed = credentialId !== (domain.dnsCredentialId || '');
  const linked = credentials?.find((c) => c.id === domain.dnsCredentialId);

  return (
    <div className={`p-4 rounded-lg border ${domain.dnsCredentialId ? 'bg-green-900/30 border-green-700' : 'bg-yellow-900/30 border-yellow-600'}`}>
      <label className="block text-sm text-neutral mb-1" htmlFor="dynhost-ovh-credential">{t('domains:wizard.dynhost.credential')} <span className="text-red-400">*</span></label>
      <p className="text-xs text-content-secondary mb-2">
        {t('domains:dynhostCredential.help')}
      </p>
      <div className="flex gap-2">
        <select id="dynhost-ovh-credential" value={credentialId} onChange={(e) => setCredentialId(e.target.value)}
          className="flex-1 px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500">
          <option value="">{t('domains:wizard.dynhost.selectCredential')}</option>
          {credentials?.filter((c) => c.provider !== 'CLOUDFLARE').map((c) => <option key={c.id} value={c.id}>{c.name} ({c.endpoint ?? 'ovh-eu'})</option>)}
        </select>
        <button type="button" onClick={() => save.mutate()} disabled={!changed || save.isPending}
          className="px-4 py-2 bg-primary-700 hover:bg-primary-800 text-white rounded-lg disabled:opacity-50 text-sm">
          {save.isPending ? t('common:saving') : t('common:save')}
        </button>
      </div>
      {linked && !changed && <p className="text-xs text-success mt-2">{t('domains:dynhostCredential.linked', { name: linked.name, endpoint: linked.endpoint ?? 'ovh-eu' })}</p>}
      {!domain.dnsCredentialId && <p className="text-xs text-yellow-200 mt-2">{t('domains:dynhostCredential.requiredBefore')}</p>}
    </div>
  );
}
