// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS — a domain's ONE TLS draft (which certificate + where TLS ends), shown by the Certificate AND Termination tabs
 * (lot IA-1a: owned by the page, so a tab switch never loses it nor splits it), and its ONE save: PUT /domains/:id
 * with what changed — the certificate fields (allowlisted by pickDomainFormFields) and, for an ADMIN on a domain that
 * may move its termination, tlsTermination (+ the custody with a Dispatcher termination); a non-admin's save carries
 * the certificate only. The server's guards (resolveCertMode, validateDirectIssuance, validateTermination) run on that
 * same route. « Synchronise » (wildcards) and « Verify the zone » stay immediate, apart from this save.
 */
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { domainApi, routeApi, traefikApi } from '../../services/api';
import { getApiErrorMessage } from '../../lib/apiError';
import { useAuthStore } from '../../stores/authStore';
import { pickDomainFormFields } from '../domains/domainFormDefaults';
import type { DomainFormData } from '../domains/GeneralTab';
import type { TerminationValue } from '../domains/TerminationSection';
import type { Domain, Route, TraefikInstance } from '../../types';

export interface WildcardAnalysis { missingWildcards?: { wildcard: string; subdomains: string[] }[]; routesAnalyzed: number; currentWildcards?: string[] }
const CERT_FIELDS = ['certificateType', 'certMode', 'wildcardSans', 'acmeCredentialId'] as const;

const certOf = (d: Domain): DomainFormData => ({
  name: d.name, description: d.description || '', traefikId: d.traefikId || '', certificateType: d.certificateType || 'LETSENCRYPT',
  certMode: d.certMode || 'DNS_WILDCARD', wildcardSans: d.wildcardSans || [], wwwRedirect: d.wwwRedirect || 'NONE',
  forceHttps: d.forceHttps !== false, disableLanOnly: d.disableLanOnly === true, acmeCredentialId: d.acmeCredentialId || '',
});
const termOf = (d: Domain): TerminationValue => ({ termination: d.tlsTermination ?? 'MASTER', custody: d.dispatcherCustody ?? 'ISOLATED' });

export type AxisAForm = ReturnType<typeof useAxisAForm>;

export function useAxisAForm(domain: Domain) {
  const { t } = useTranslation('domains');
  const queryClient = useQueryClient();
  const isAdmin = useAuthStore((s) => s.isAdmin());
  const { data: instances } = useQuery<TraefikInstance[]>({ queryKey: ['traefik-instances'], queryFn: () => traefikApi.getInstances().then((r) => r.data) });
  const instance = instances?.find((i) => i.id === domain.traefikId);
  const [formData, setFormData] = useState<DomainFormData>(() => certOf(domain));
  const [term, setTerm] = useState<TerminationValue>(() => termOf(domain));
  const [routes, setRoutes] = useState<Route[]>([]);
  const [analysis, setAnalysis] = useState<WildcardAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  useEffect(() => {
    setFormData(certOf(domain)); setTerm(termOf(domain));
    routeApi.getRoutes({ domainId: domain.id }).then((r) => setRoutes(r.data)).catch(() => setRoutes([]));
    if (domain.certificateType !== 'LETSENCRYPT') return;
    setAnalyzing(true);
    domainApi.analyzeWildcards(domain.id).then((r) => setAnalysis(r.data)).catch(() => setAnalysis(null)).finally(() => setAnalyzing(false));
  }, [domain]);

  /** A domain that may end its TLS on its Dispatcher (Let's Encrypt, behind a Master, no WAF there) — judged on the DRAFT's
   *  certificate type (lot IA-2a, A4): switching to Let's Encrypt in the form offers the termination before any save. */
  const canMove = formData.certificateType === 'LETSENCRYPT' && instance?.role === 'DISPATCHER' && !!instance.parentId;
  const base = certOf(domain);
  const certDirty = CERT_FIELDS.some((k) => JSON.stringify(formData[k]) !== JSON.stringify(base[k]));
  const baseTerm = termOf(domain);
  const termDirty = term.termination !== baseTerm.termination || (term.termination === 'DISPATCHER' && term.custody !== baseTerm.custody);
  const sendsTermination = isAdmin && canMove && !instance?.wafEnabled && termDirty;

  const refresh = () => { for (const k of [['domains'], ['domain', domain.id]]) queryClient.invalidateQueries({ queryKey: k }); };
  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = certDirty ? pickDomainFormFields(Object.fromEntries(CERT_FIELDS.map((k) => [k, formData[k]]))) : {};
      // Track 1 lot 2: the custody only goes with a Dispatcher termination (the server stores none on the Master).
      if (sendsTermination) Object.assign(body, term.termination === 'DISPATCHER' ? { tlsTermination: term.termination, dispatcherCustody: term.custody } : { tlsTermination: term.termination });
      return domainApi.updateDomain(domain.id, body);
    },
    onSuccess: () => {
      toast.success(t('domains:detail.updated'));
      refresh();
    },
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
  const reset = () => { setFormData(certOf(domain)); setTerm(termOf(domain)); };
  return { formData, setFormData, term, setTerm, routes, analysis, analyzing, save, sync, reset, canMove,
    dirty: certDirty || (isAdmin && termDirty), certDirty, termDirty };
}
