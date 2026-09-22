import { useState, useMemo, FormEvent } from 'react';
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
const SS_PENDING_BACKEND = 'pendingBackendId';
const ALL_GROUPS: FormGroup[] = ['identity', 'backends', 'loadBalancer', 'healthCheck', 'monitoring', 'route', 'routeOptions'];

function readDraft(): ServiceFormValues | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ServiceFormValues;
    return parsed && parsed.service && parsed.route ? parsed : null;
  } catch { return null; }
}

export default function ServiceNew() {
  const { t } = useTranslation(['services', 'common']);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get('returnTo');

  // Resume a saved draft silently when we come back from /backends/new (the
  // BackendInput placed a pendingBackendId); otherwise offer it in a banner.
  // The snapshot is taken BEFORE the draft hook mounts, since the hook drops the
  // stored draft when it does not auto-resume.
  const [draftSnapshot] = useState<ServiceFormValues | null>(() => {
    const hasPendingBackend = !!sessionStorage.getItem(SS_PENDING_BACKEND);
    const draft = readDraft();
    return draft && !hasPendingBackend ? draft : null;
  });
  const [showDraftBanner, setShowDraftBanner] = useState(() => draftSnapshot !== null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { values, setValues, setService, setRoute, validate, clearDraft } = useServiceForm(DRAFT_KEY, {
    resumeWhen: () => !!sessionStorage.getItem(SS_PENDING_BACKEND),
  });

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

  // Same outcome as before: a name and at least one usable backend row are
  // required; incomplete rows are silently ignored (they are filtered out of
  // the payload too). The remaining groups mirror the backend contract, so a
  // value they reject would have been a 400 anyway — now it is caught here.
  const validateAll = (): boolean => {
    const candidate: ServiceFormValues = {
      ...values, service: { ...values.service, backends: values.service.backends.filter(isValidBackendRow) },
    };
    const res = validate(ALL_GROUPS, candidate);
    if (res.ok) return true;
    if (!values.service.name.trim()) { toast.error(t('services:wizard.nameRequired')); return false; }
    if (res.errors['service.backends']) { toast.error(t('services:wizard.backendUrlRequired')); return false; }
    const [field, message] = Object.entries(res.errors)[0];
    toast.error(`${field}: ${message}`);
    return false;
  };

  const getServiceUrl = (): string => deriveServiceUrl(values.service.backends, backendHosts);

  const getPreviewUrl = (): string => {
    const dn = domains?.find(d => d.id === values.route.domainId)?.name || 'domain.com';
    return `${values.route.subdomain === '@' ? dn : `${values.route.subdomain}.${dn}`}${values.route.pathPrefix || ''}`;
  };

  const handleCancel = () => {
    if (!confirmLeave()) return;
    clearDraft();
    if (returnTo) navigate(returnTo);
    else navigate('/services');
  };

  const handleDiscardDraft = () => {
    clearDraft();
    setShowDraftBanner(false);
  };

  const handleResumeDraft = () => {
    if (draftSnapshot) setValues(draftSnapshot);
    setShowDraftBanner(false);
  };

  const handleSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!validateAll()) return;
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
      clearDraft();
      if (returnTo) navigate(returnTo);
      else navigate(`/services/${serviceId}`);
    } catch (error) {
      console.error('[ServiceNew] submission error:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="p-8">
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

        <form onSubmit={handleSubmit}
          className="bg-surface-secondary rounded-xl border border-border overflow-hidden">
          <section className="p-8 border-b border-border">
            <div className="mb-6">
              <div className="flex items-center gap-2 text-sm text-primary-400 uppercase tracking-wider font-semibold">
                <span className="w-6 h-6 rounded-full bg-primary-500/20 flex items-center justify-center text-xs">1</span>
                {t('services:wizard.stepService')}
              </div>
            </div>
            <StepServiceInfo service={values.service} setService={setService} />
          </section>

          <section className="p-8 border-b border-border">
            <div className="mb-6">
              <div className="flex items-center gap-2 text-sm text-primary-400 uppercase tracking-wider font-semibold">
                <span className="w-6 h-6 rounded-full bg-primary-500/20 flex items-center justify-center text-xs">2</span>
                {t('services:wizard.stepDomainRoute')}
              </div>
            </div>
            <StepDomainRoute route={values.route} setRoute={setRoute} domains={domains} getPreviewUrl={getPreviewUrl} getServiceUrl={getServiceUrl} />
          </section>

          <section className="p-8 border-b border-border">
            <div className="mb-6">
              <div className="flex items-center gap-2 text-sm text-primary-400 uppercase tracking-wider font-semibold">
                <span className="w-6 h-6 rounded-full bg-primary-500/20 flex items-center justify-center text-xs">3</span>
                {t('services:wizard.stepOptions')}
              </div>
            </div>
            <StepOptions values={values} setService={setService} setRoute={setRoute} getPreviewUrl={getPreviewUrl} getServiceUrl={getServiceUrl} />
          </section>

          <div className="p-6 flex justify-end gap-3">
            <button type="button" onClick={handleCancel} disabled={isSubmitting}
              className="px-4 py-2 text-content-secondary hover:text-content-primary disabled:opacity-50">
              {t('common:cancel')}
            </button>
            <button type="submit" disabled={isSubmitting}
              className="px-6 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white disabled:opacity-50">
              {isSubmitting ? t('common:creating') : t('services:wizard.createService')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
