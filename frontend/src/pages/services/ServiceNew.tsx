// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useMemo, useEffect, FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ServerIcon, XCircleIcon } from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import { serviceApi, domainApi, routeApi, backendApi } from '../../services/api';
import StepServiceInfo from '../../components/serviceWizard/StepServiceInfo';
import StepDomainRoute from '../../components/serviceWizard/StepDomainRoute';
import StepOptions from '../../components/serviceWizard/StepOptions';
import Stepper from '../../components/Stepper';
import { useStepSettle } from '../../hooks/useStepSettle';
import { useServiceForm } from '../../hooks/useServiceForm';
import {
  deriveServiceUrl, isValidBackendRow, toCreateServicePayload, toCreateRoutePayload,
} from '../../lib/serviceFormModel';
import type { ServiceFormValues } from '../../lib/serviceFormModel';
import type { FormGroup } from '../../lib/serviceFormSchema';
import type { Domain, Backend } from '../../types';
import NewPageHeader from '../../components/NewPageHeader';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';

const DRAFT_KEY = 'serviceNew.draft';
const STEP_KEY = 'serviceNew.step';
const SS_PENDING_BACKEND = 'pendingBackendId';
const SS_PENDING_DOMAIN = 'pendingDomainId';

const STEP_LABELS = ['stepService', 'stepDomainRoute', 'stepOptions'] as const;
const LAST_STEP = STEP_LABELS.length - 1;
/** Groups validated when leaving each step; the final submit validates everything. */
const STEP_GROUPS: FormGroup[][] = [
  ['identity', 'backends', 'loadBalancer', 'healthCheck'],
  ['route', 'routeOptions'],
  ['monitoring'],
];
const ALL_GROUPS: FormGroup[] = ['identity', 'backends', 'loadBalancer', 'healthCheck', 'monitoring', 'route', 'routeOptions'];

function readDraft(): ServiceFormValues | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ServiceFormValues;
    return parsed && parsed.service && parsed.route ? parsed : null;
  } catch { return null; }
}

function readStep(): number {
  const n = Number(sessionStorage.getItem(STEP_KEY));
  return Number.isInteger(n) && n >= 0 && n <= LAST_STEP ? n : 0;
}

export default function ServiceNew() {
  const { t } = useTranslation(['services', 'common']);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get('returnTo');

  // Resume a saved draft silently when we come back from /backends/new (the
  // BackendInput placed a pendingBackendId); otherwise offer it in a banner.
  // The snapshot (values + step) is taken BEFORE the draft hook mounts, since
  // the hook drops the stored draft when it does not auto-resume.
  const [draftSnapshot] = useState<{ values: ServiceFormValues; step: number } | null>(() => {
    const hasPendingBackend = !!sessionStorage.getItem(SS_PENDING_BACKEND);
    const draft = readDraft();
    return draft && !hasPendingBackend ? { values: draft, step: readStep() } : null;
  });
  const [showDraftBanner, setShowDraftBanner] = useState(() => draftSnapshot !== null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [step, setStep] = useState<number>(() => {
    if (sessionStorage.getItem(SS_PENDING_DOMAIN)) return 1;          // back from /domains/new → Domain & Route
    if (sessionStorage.getItem(SS_PENDING_BACKEND)) return readStep(); // back from /backends/new → where we were
    return 0;
  });
  useEffect(() => { sessionStorage.setItem(STEP_KEY, String(step)); }, [step]);
  // One click on Next must never submit: distinct keys below keep Create a NEW node, and
  // isSettling() refuses a submit that follows the step change too closely (see useStepSettle).
  const { settling, isSettling } = useStepSettle(step);

  const { values, setValues, setService, setRoute, validate, clearDraft } = useServiceForm(DRAFT_KEY, {
    resumeWhen: () => !!sessionStorage.getItem(SS_PENDING_BACKEND),
  });
  const clearAll = () => { clearDraft(); sessionStorage.removeItem(STEP_KEY); };

  const isDirty = values.service.name.trim() !== '' || values.service.backends.some(b => b.backendId);
  const { confirmLeave } = useUnsavedChanges(isDirty && !isSubmitting);

  const getReturnHint = (): { label: string; to: string } | null => {
    if (!returnTo) return null;
    return { label: t('common:newPage.cameFromPrevious'), to: returnTo };
  };

  const { data: domains } = useQuery<Domain[]>({
    queryKey: ['domains'],
    queryFn: () => domainApi.getDomains().then((res: AxiosResponse) => res.data),
  });

  const { data: backendsList } = useQuery<Backend[]>({
    queryKey: ['backends'],
    queryFn: () => backendApi.list().then((res: AxiosResponse) => res.data),
  });
  const backendHosts = useMemo(
    () => Object.fromEntries((backendsList ?? []).map(b => [b.id, b.host])) as Record<string, string>,
    [backendsList]
  );

  const createServiceMut = useMutation({
    mutationFn: (data: Record<string, unknown>) => serviceApi.createService(data),
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('services:wizard.failedCreate')),
  });
  const createRouteMut = useMutation({
    mutationFn: (data: Record<string, unknown>) => routeApi.createRoute(data),
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('services:wizard.failedCreateRoute')),
  });

  // Incomplete backend rows are silently ignored (they are filtered out of the
  // payload too); a name and at least one usable row are the legacy gates.
  // Step 2 is optional: without a domain there is no route to validate.
  const runValidation = (groups: FormGroup[]): boolean => {
    const candidate: ServiceFormValues = {
      ...values, service: { ...values.service, backends: values.service.backends.filter(isValidBackendRow) },
    };
    const res = validate(groups, candidate);
    if (res.ok) return true;
    if (res.errors['service.name'] && !values.service.name.trim()) { toast.error(t('services:wizard.nameRequired')); return false; }
    if (res.errors['service.backends']) { toast.error(t('services:wizard.backendUrlRequired')); return false; }
    const [field, message] = Object.entries(res.errors)[0];
    toast.error(`${field}: ${message}`);
    return false;
  };
  const validateStep = (i: number): boolean => {
    if (i === 1 && !values.route.domainId) return true;
    return runValidation(STEP_GROUPS[i]);
  };

  const goNext = () => { if (validateStep(step)) setStep(s => Math.min(s + 1, LAST_STEP)); };
  const goPrevious = () => setStep(s => Math.max(s - 1, 0));

  const getServiceUrl = (): string => deriveServiceUrl(values.service.backends, backendHosts);

  const getPreviewUrl = (): string => {
    const dn = domains?.find(d => d.id === values.route.domainId)?.name || 'domain.com';
    return `${values.route.subdomain === '@' ? dn : `${values.route.subdomain}.${dn}`}${values.route.pathPrefix || ''}`;
  };

  const handleCancel = () => {
    if (!confirmLeave()) return;
    clearAll();
    if (returnTo) navigate(returnTo);
    else navigate('/services');
  };

  const handleDiscardDraft = () => {
    clearAll();
    setShowDraftBanner(false);
  };

  const handleResumeDraft = () => {
    if (draftSnapshot) { setValues(draftSnapshot.values); setStep(draftSnapshot.step); }
    setShowDraftBanner(false);
  };

  const handleSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (step < LAST_STEP) { goNext(); return; } // Enter on an earlier step advances, never creates
    if (isSettling()) return; // the click that navigated here must not create (synchronous ref check)
    if (!runValidation(ALL_GROUPS)) return;
    setIsSubmitting(true);
    try {
      const r = await createServiceMut.mutateAsync(toCreateServicePayload(values));
      const serviceId = (r as AxiosResponse<{ id: string }>).data.id;

      const routePayload = toCreateRoutePayload(values, {
        serviceId,
        domainName: domains?.find(d => d.id === values.route.domainId)?.name ?? '',
        backendHosts,
      });
      if (routePayload) await createRouteMut.mutateAsync(routePayload);

      toast.success(t('services:wizard.serviceCreated'));
      ['services', 'domains', 'routes', 'pending-changes', 'backends'].forEach(k => queryClient.invalidateQueries({ queryKey: [k] }));
      clearAll();
      if (returnTo) navigate(returnTo);
      else navigate(`/services/${serviceId}`);
    } catch (error) {
      console.error('[ServiceNew] submission error:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const stepContent = [
    <StepServiceInfo key="service" service={values.service} setService={setService} />,
    <StepDomainRoute key="route" route={values.route} setRoute={setRoute} domains={domains} getPreviewUrl={getPreviewUrl} getServiceUrl={getServiceUrl} />,
    <StepOptions key="options" values={values} setService={setService} setRoute={setRoute} getPreviewUrl={getPreviewUrl} getServiceUrl={getServiceUrl} />,
  ];

  return (
    <div className="p-4 sm:p-8">
      <div className="max-w-3xl mx-auto">
        <NewPageHeader
          title={t('services:wizard.newService')}
          description={t('services:newPage.description')}
          icon={ServerIcon}
          crumbs={[
            { label: t('services:newPage.breadcrumb'), to: '/services' },
            { label: t('services:newPage.new') },
          ]}
          returnHint={getReturnHint()}
        />

        {showDraftBanner && (
          <div className="mb-6 p-4 bg-amber-500/10 border border-amber-500/30 rounded-lg flex items-center justify-between gap-4">
            <div className="text-sm text-content-primary">
              {t('services:newPage.draftBanner')}
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <button onClick={handleResumeDraft}
                className="px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 rounded text-sm text-amber-300">
                {t('services:newPage.resumeDraft')}
              </button>
              <button onClick={handleDiscardDraft}
                className="p-1.5 text-content-secondary hover:text-content-primary" aria-label={t('services:newPage.discardDraft')}>
                <XCircleIcon className="h-5 w-5" />
              </button>
            </div>
          </div>
        )}

        {/* No overflow-hidden here: the backend picker's dropdown (absolute,
            up to 24rem) must be able to spill past the card's bottom edge on the
            short wizard steps. Nothing inside the card needs corner clipping. */}
        <form onSubmit={handleSubmit}
          className="bg-surface-secondary rounded-xl border border-border">
          <section className="p-8 border-b border-border">
            <Stepper steps={STEP_LABELS.map(k => t(`services:wizard.${k}`))} current={step} onSelect={setStep} />
            {stepContent[step]}
          </section>

          <div className="p-6 flex justify-between gap-3">
            <button type="button" onClick={handleCancel} disabled={isSubmitting}
              className="px-4 py-2 text-content-secondary hover:text-content-primary disabled:opacity-50">
              {t('common:cancel')}
            </button>
            <div className="flex gap-3">
              {step > 0 && (
                <button type="button" onClick={goPrevious} disabled={isSubmitting}
                  className="px-4 py-2 bg-surface-tertiary hover:bg-surface-tertiary/70 rounded-lg text-content-primary disabled:opacity-50">
                  {t('services:wizard.previous')}
                </button>
              )}
              {step < LAST_STEP ? (
                <button key="next" type="button" onClick={goNext}
                  className="px-6 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white">
                  {t('services:wizard.next')}
                </button>
              ) : (
                <button key="create" type="submit" disabled={isSubmitting || settling}
                  className="px-6 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white disabled:opacity-50">
                  {isSubmitting ? t('common:creating') : t('services:wizard.createService')}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
