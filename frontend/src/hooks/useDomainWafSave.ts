// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Brique 4-bis — save ONE domain's WAF (PUT /domains/:id/waf, the brique 4 route) from the WAF page; the server
 * guards (internal Dispatcher, TLS ended at the Dispatcher, lot 2 conflict, Master routing not applied) are said,
 * never swallowed. Refreshes the domain, its Dispatcher and the lists that show the WAF state.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { domainApi } from '../services/api';
import { getApiErrorMessage } from '../lib/apiError';
import type { WafExclusion, WafLevel, WafMode } from '../types';

export interface DomainWafPatch { wafEnabled?: boolean; wafMode?: WafMode; wafLevel?: WafLevel; wafExclusions?: WafExclusion[] }
const KNOWN = ['WAF_TERMINATION_CONFLICT', 'WAF_DOMAIN_TERMINATES', 'WAF_NEEDS_INTERNAL_DISPATCHER', 'WAF_NOT_APPLIED'];

export function useDomainWafRefresh(domainId: string, instanceId: string) {
  const queryClient = useQueryClient();
  return () => {
    for (const k of [['domain-waf', domainId], ['domain', domainId], ['domains'], ['traefik-instances'], ['traefik-instance', instanceId]]) {
      queryClient.invalidateQueries({ queryKey: k });
    }
  };
}

export function useDomainWafSave(domainId: string, instanceId: string) {
  const { t } = useTranslation('domains');
  const refresh = useDomainWafRefresh(domainId, instanceId);
  return useMutation({
    mutationFn: (data: DomainWafPatch) => domainApi.setWaf(domainId, data),
    onSuccess: () => { toast.success(t('domains:waf.saved')); refresh(); },
    onError: (e: unknown) => {
      const body = (e as { response?: { data?: { code?: string; domains?: string[] } } }).response?.data;
      if (body?.code && KNOWN.includes(body.code)) toast.error(t(`domains:waf.errors.${body.code}`, { domains: body.domains?.join(', ') ?? '' }), { duration: 10_000 });
      else toast.error(getApiErrorMessage(e, t('domains:waf.failed')));
      refresh();
    },
  });
}
