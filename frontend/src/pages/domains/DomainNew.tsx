// SPDX-License-Identifier: AGPL-3.0-or-later
import { FormEvent, useEffect, useState, type ReactElement } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { GlobeAltIcon } from '@heroicons/react/24/outline';
import type { AxiosResponse } from 'axios';
import { domainApi, traefikApi, dnsApi, dynhostApi, settingsApi } from '../../services/api';
import { getApiErrorMessage } from '../../lib/apiError';
import type { TraefikInstance, AppSettings } from '../../types/models';
import NewPageHeader from '../../components/NewPageHeader';
import Stepper from '../../components/Stepper';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import { useFormDraft } from '../../hooks/useFormDraft';
import { useStepSettle } from '../../hooks/useStepSettle';
import StepDomain from './wizard/StepDomain';
import StepRouting from './wizard/StepRouting';
import StepChallenge from './wizard/StepChallenge';
import StepDynHost from './wizard/StepDynHost';
import StepSummary, { type CreationOutcome } from './wizard/StepSummary';
import { DOMAIN_WIZARD_INITIAL, stepKeys, toCreateDomainPayload, toDynHostPayload } from './wizard/payload';
import { challengeStatus, type DelegationCheckResult, type DomainWizardValues, type StepKey } from './wizard/types';
import { DOMAIN_NAME_RE, isLocalDomainName } from './wizard/localDomain';

const DRAFT_KEY = 'domainNew.draft';
const STEP_KEY = 'domainNew.step';
/** Set for ServiceNew when we came from its "new domain" link (see StepDomainRoute). */
const SS_PENDING_DOMAIN = 'pendingDomainId';

/**
 * Domain creation wizard (lot 3 ACME): Domain / Routing / DNS challenge / DynHost
 * / Summary. Same mechanics as ServiceNew (Stepper, draft + step persisted,
 * per-step validation, Enter advances). The DNS challenge step is blocking but
 * skippable; it disappears for local-suffix domains (no public zone); the DynHost step only
 * exists when asked. The POST /domains payload is the legacy form's, unchanged.
 */
export default function DomainNew() {
  const { t } = useTranslation(['domains', 'common']);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get('returnTo');

  const [values, setValues, clearDraft] = useFormDraft<DomainWizardValues>(DRAFT_KEY, DOMAIN_WIZARD_INITIAL, { sensitiveFields: ['dynhostPassword'] });
  const { data: appSettings } = useQuery<AppSettings>({
    queryKey: ['app-settings'],
    queryFn: () => settingsApi.getSettings().then((r: AxiosResponse) => r.data),
  });
  const hubZone = appSettings ? (appSettings.acmeDelegationZone ?? null) : undefined;
  const localSuffixes = appSettings?.dnsLocalSuffixes;
  const keys = stepKeys(values, localSuffixes);
  const [stepKey, setStepKey] = useState<StepKey>(() => {
    const saved = sessionStorage.getItem(STEP_KEY) as StepKey | null;
    return saved && (['domain', 'routing', 'challenge', 'dynhost', 'summary'] as StepKey[]).includes(saved) ? saved : 'domain';
  });
  // A step can vanish (local name typed, DynHost unchecked): fall back to the nearest one.
  const step = Math.max(0, keys.indexOf(stepKey) === -1 ? Math.min(keys.length - 1, stepKeyRank(stepKey)) : keys.indexOf(stepKey));
  const current = keys[step];
  const isLast = step === keys.length - 1;
  useEffect(() => { sessionStorage.setItem(STEP_KEY, current); }, [current]);
  // Same guard as the service wizard: one click on Next must never submit (distinct keys + sync check).
  const { settling, isSettling } = useStepSettle(current);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [outcome, setOutcome] = useState<CreationOutcome | null>(null);
  const isDirty = values.domain.name !== '' || values.domain.description !== '' || values.domain.traefikId !== '';
  const { confirmLeave } = useUnsavedChanges(isDirty && !isSubmitting && !outcome);

  const { data: instances } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((r: AxiosResponse) => r.data),
  });

  const verify = useMutation({
    mutationFn: () => domainApi.checkDelegation(values.domain.name.trim().toLowerCase()).then((r: AxiosResponse<DelegationCheckResult>) => r.data),
    onSuccess: (result) => setValues((v) => ({ ...v, challenge: { result, acknowledged: false } })),
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, t('domains:wizard.challenge.verifyFailed'))),
  });

  const validateStep = (key: StepKey): boolean => {
    if (key === 'domain') {
      if (!DOMAIN_NAME_RE.test(values.domain.name.trim()) || values.domain.name.length > 253) { toast.error(t('domains:wizard.nameInvalid')); return false; }
      if (!values.domain.traefikId) { toast.error(t('domains:wizard.instanceRequired')); return false; }
      // S6: a pure local suffix cannot get a publicly trusted certificate — passable, but consciously.
      if (isLocalDomainName(values.domain.name, localSuffixes) && !values.options.localSuffixAcknowledged) { toast.error(t('domains:wizard.localAckRequired')); return false; }
      return true;
    }
    if (key === 'challenge') {
      // Split-DNS S1: with the internal zone requested, the TXT blocker must be verified ok, or explicitly skipped.
      if (values.options.setupLocalDns) {
        const b = values.challenge.blocker ?? { result: null, acknowledged: false };
        if (!(b.result?.ok || b.acknowledged)) { toast.error(t('domains:blocker.blocked')); return false; }
      }
      if (hubZone === null) return true; // no hub configured: passable warning, never blocking
      const status = challengeStatus(values.challenge);
      if (status === 'delegated' || status === 'managed' || status === 'no-hub') return true;
      if (status === 'idle') { toast.error(t('domains:wizard.challenge.verifyFirst')); return false; }
      if (!values.challenge.acknowledged) { toast.error(t('domains:wizard.challenge.blocked')); return false; }
      return true;
    }
    if (key === 'dynhost') {
      if (values.dynhost.provider === 'OVH_API') {
        if (!values.options.dnsCredentialId) { toast.error(t('domains:wizard.dynhost.credentialRequired')); return false; }
      } else if (!values.dynhost.username || !values.dynhostPassword) { toast.error(t('domains:wizard.dynhost.credentialsRequired')); return false; }
      return true;
    }
    return true;
  };

  const goNext = () => { if (validateStep(current)) setStepKey(keys[Math.min(step + 1, keys.length - 1)]); };
  const goPrevious = () => setStepKey(keys[Math.max(step - 1, 0)]);
  const clearAll = () => { clearDraft(); sessionStorage.removeItem(STEP_KEY); };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isLast) { goNext(); return; } // Enter on an earlier step advances, never creates
    if (isSettling()) return; // the click that navigated here must not create (synchronous ref check)
    if (!keys.every(validateStep)) return;
    setIsSubmitting(true);
    let domainId: string;
    let domainName: string;
    try {
      const r = await domainApi.createDomain(toCreateDomainPayload(values));
      domainId = r.data.id as string; domainName = r.data.name as string;
    } catch (error) {
      toast.error(getApiErrorMessage(error, t('domains:newPage.createFailed')));
      setIsSubmitting(false);
      return;
    }
    // Follow-ups run without a transaction: the domain is KEPT whatever happens next.
    const result: CreationOutcome = { domainId, localDns: 'skipped', dynhost: 'skipped' };
    if (values.options.setupLocalDns) {
      try { await dnsApi.setupLocal(domainName); result.localDns = 'ok'; } catch { result.localDns = 'failed'; }
    }
    if (values.options.wantDynHost) {
      try { await dynhostApi.saveConfig(domainId, toDynHostPayload(values)); result.dynhost = 'ok'; }
      catch (error) { result.dynhost = 'failed'; result.dynhostError = getApiErrorMessage(error, ''); }
    }
    queryClient.invalidateQueries({ queryKey: ['domains'] });
    clearAll();
    setIsSubmitting(false);
    if (result.localDns === 'failed' || result.dynhost === 'failed') {
      toast.error(t('domains:wizard.summary.partial'));
      setOutcome(result); // stay: the summary shows what succeeded / failed, with a link to the domain
      return;
    }
    toast.success(t('domains:newPage.created'));
    if (returnTo) { sessionStorage.setItem(SS_PENDING_DOMAIN, domainId); navigate(returnTo); }
    else navigate(`/domains/${domainId}`);
  };

  const handleCancel = () => {
    if (!confirmLeave()) return;
    clearAll();
    navigate(returnTo || '/domains');
  };

  const content: Record<StepKey, ReactElement> = {
    domain: <StepDomain values={values} setValues={setValues} instances={instances} localSuffixes={localSuffixes} />,
    routing: <StepRouting values={values} setValues={setValues} />,
    challenge: <StepChallenge values={values} setValues={setValues} hubZone={hubZone} onVerify={() => verify.mutate()} verifying={verify.isPending} />,
    dynhost: <StepDynHost values={values} setValues={setValues} />,
    summary: <StepSummary values={values} instances={instances} hubZone={hubZone} outcome={outcome} localSuffixes={localSuffixes} />,
  };

  return (
    <div className="p-4 sm:p-8">
      <div className="max-w-3xl mx-auto">
        <NewPageHeader title={t('domains:newPage.title')} description={t('domains:newPage.description')} icon={GlobeAltIcon}
          crumbs={[{ label: t('domains:newPage.breadcrumb'), to: '/domains' }, { label: t('domains:newPage.new') }]}
          returnHint={returnTo ? { label: returnTo.startsWith('/services/new') ? t('common:newPage.cameFromService') : t('common:newPage.cameFromPrevious'), to: returnTo } : null} />

        <form onSubmit={handleSubmit} className="bg-surface-secondary rounded-xl border border-border">
          <section className="p-8 border-b border-border">
            <Stepper steps={keys.map((k) => t(`domains:wizard.steps.${k}`))} current={step} onSelect={(i) => setStepKey(keys[i])} />
            {content[current]}
          </section>
          <div className="p-6 flex justify-between gap-3">
            <button type="button" onClick={handleCancel} disabled={isSubmitting} className="px-4 py-2 text-content-secondary hover:text-content-primary disabled:opacity-50">{t('common:cancel')}</button>
            <div className="flex gap-3">
              {step > 0 && !outcome && (
                <button type="button" onClick={goPrevious} disabled={isSubmitting} className="px-4 py-2 bg-surface-tertiary hover:bg-surface-tertiary/70 rounded-lg text-content-primary disabled:opacity-50">{t('domains:wizard.previous')}</button>
              )}
              {!isLast ? (
                <button key="next" type="button" onClick={goNext} className="px-6 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white">{t('domains:wizard.next')}</button>
              ) : !outcome ? (
                <button key="create" type="submit" disabled={isSubmitting || settling} className="px-6 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white disabled:opacity-50">
                  {isSubmitting ? t('domains:wizard.creating') : t('domains:wizard.create')}
                </button>
              ) : null}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

function stepKeyRank(key: StepKey): number {
  return (['domain', 'routing', 'challenge', 'dynhost', 'summary'] as StepKey[]).indexOf(key);
}
