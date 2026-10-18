// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS C1 — the certificate configuration of ONE domain (type, ACME mode, issuance, wildcard SANs), edited from
 * the TLS home with the SAME data and routes as the domain's Certificate tab (DomainDetail): GET /routes (per-host
 * count, warnings), GET /domains/:id/wildcards/analyze, POST …/wildcards/sync, and PUT /domains/:id with ONLY these
 * fields (allowlisted by pickDomainFormFields) — the server's guards (resolveCertMode, validateDirectIssuance,
 * validateTermination) run on that same route.
 */
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { domainApi, routeApi } from '../../services/api';
import { getApiErrorMessage } from '../../lib/apiError';
import { pickDomainFormFields } from '../domains/domainFormDefaults';
import type { DomainFormData } from '../domains/GeneralTab';
import type { Domain, Route } from '../../types';

export interface WildcardAnalysis { missingWildcards?: { wildcard: string; subdomains: string[] }[]; routesAnalyzed: number; currentWildcards?: string[] }
const CERT_FIELDS = ['certificateType', 'certMode', 'wildcardSans', 'acmeCredentialId'] as const;

const fromDomain = (d: Domain): DomainFormData => ({
  name: d.name, description: d.description || '', traefikId: d.traefikId || '', certificateType: d.certificateType || 'LETSENCRYPT',
  certMode: d.certMode || 'DNS_WILDCARD', wildcardSans: d.wildcardSans || [], wwwRedirect: d.wwwRedirect || 'NONE',
  forceHttps: d.forceHttps !== false, disableLanOnly: d.disableLanOnly === true, acmeCredentialId: d.acmeCredentialId || '',
});

export function useDomainCertConfig(domain: Domain) {
  const { t } = useTranslation('domains');
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState<DomainFormData>(() => fromDomain(domain));
  const [routes, setRoutes] = useState<Route[]>([]);
  const [analysis, setAnalysis] = useState<WildcardAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  useEffect(() => {
    setFormData(fromDomain(domain));
    routeApi.getRoutes({ domainId: domain.id }).then((r) => setRoutes(r.data)).catch(() => setRoutes([]));
    if (domain.certificateType !== 'LETSENCRYPT') return;
    setAnalyzing(true);
    domainApi.analyzeWildcards(domain.id).then((r) => setAnalysis(r.data)).catch(() => setAnalysis(null)).finally(() => setAnalyzing(false));
  }, [domain]);

  const refresh = () => { for (const k of [['domains'], ['domain', domain.id]]) queryClient.invalidateQueries({ queryKey: k }); };
  const save = useMutation({
    mutationFn: () => {
      const subset = Object.fromEntries(CERT_FIELDS.map((k) => [k, formData[k]]));
      return domainApi.updateDomain(domain.id, pickDomainFormFields(subset));
    },
    onSuccess: () => { toast.success(t('domains:detail.updated')); refresh(); },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, t('domains:detail.updateFailed'))),
  });
  const sync = useMutation({
    mutationFn: () => domainApi.syncWildcards(domain.id),
    onSuccess: (res: { data: WildcardAnalysis & { added?: string[] } }) => {
      if (!res.data.added?.length) { toast.success(t('domains:detail.wildcardsUpToDate')); return; }
      toast.success(t('domains:detail.wildcardsAdded', { list: res.data.added.join(', ') }));
      setFormData((p) => ({ ...p, wildcardSans: res.data.currentWildcards || p.wildcardSans }));
      domainApi.analyzeWildcards(domain.id).then((r) => setAnalysis(r.data)).catch(() => {});
      refresh();
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, t('domains:detail.syncFailed'))),
  });
  const base = fromDomain(domain);
  const dirty = CERT_FIELDS.some((k) => JSON.stringify(formData[k]) !== JSON.stringify(base[k]));
  return { formData, setFormData, routes, analysis, analyzing, save, sync, dirty };
}
