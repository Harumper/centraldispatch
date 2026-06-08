import { useState, useEffect, FormEvent } from 'react';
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
import { DEFAULT_FORM_DATA } from '../../components/serviceWizard/wizardTypes';
import type { WizardFormData } from '../../components/serviceWizard/wizardTypes';
import type { Domain, Backend } from '../../types';
import NewPageHeader from '../../components/NewPageHeader';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';

const SS_FORM = 'serviceNew.formData';
const SS_PENDING_BACKEND = 'pendingBackendId';

function loadDraft(): WizardFormData | null {
  try {
    const raw = sessionStorage.getItem(SS_FORM);
    if (!raw) return null;
    return JSON.parse(raw) as WizardFormData;
  } catch { return null; }
}

function clearDraft(): void {
  sessionStorage.removeItem(SS_FORM);
}


export default function ServiceNew() {
  const { t } = useTranslation(['services', 'common']);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get('returnTo');

  // On first mount, decide whether to resume a saved draft.
  // Auto-resume silently when we're coming back from /backends/new
  // (the BackendSelector placed a pendingBackendId). Otherwise show a banner.
  const [formData, setFormData] = useState<WizardFormData>(() => {
    const draft = loadDraft();
    const hasPendingBackend = !!sessionStorage.getItem(SS_PENDING_BACKEND);
    if (draft && hasPendingBackend) return draft;
    return { ...DEFAULT_FORM_DATA };
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showDraftBanner, setShowDraftBanner] = useState(() => {
    const draft = loadDraft();
    const hasPendingBackend = !!sessionStorage.getItem(SS_PENDING_BACKEND);
    return !!draft && !hasPendingBackend;
  });

  const isDirty = formData.name.trim() !== '' || formData.backends.some(b => b.backendId);
  const { confirmLeave } = useUnsavedChanges(isDirty && !isSubmitting);

  const getReturnHint = (): { label: string; to: string } | null => {
    if (!returnTo) return null;
    return { label: t('common:newPage.cameFromPrevious'), to: returnTo };
  };

  // Persist on every change so a round-trip to /backends/new restores state.
  useEffect(() => {
    sessionStorage.setItem(SS_FORM, JSON.stringify(formData));
  }, [formData]);

  const { data: domains } = useQuery<Domain[]>({
    queryKey: ['domains'],
    queryFn: () => domainApi.getDomains().then((res: AxiosResponse) => res.data),
  });

  const { data: backendsList } = useQuery<Backend[]>({
    queryKey: ['backends'],
    queryFn: () => backendApi.list().then((res: AxiosResponse) => res.data),
  });

  const createServiceMut = useMutation({
    mutationFn: (data: Record<string, unknown>) => serviceApi.createService(data),
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('services:wizard.failedCreate')),
  });
  const createRouteMut = useMutation({
    mutationFn: (data: Record<string, unknown>) => routeApi.createRoute(data),
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('services:wizard.failedCreateRoute')),
  });

  const validateAll = (): boolean => {
    if (!formData.name.trim()) { toast.error(t('services:wizard.nameRequired')); return false; }
    const validBackends = formData.backends.filter(b => (b.backendId || b.host.trim()) && b.port > 0);
    if (validBackends.length === 0) {
      toast.error(t('services:wizard.backendUrlRequired')); return false;
    }
    return true;
  };

  const getServiceUrl = (): string => {
    const first = formData.backends.find(b => (b.backendId || b.host.trim()) && b.port > 0);
    if (!first) return '';
    const host = first.backendId
      ? (backendsList?.find(b => b.id === first.backendId)?.host || '<backend>')
      : first.host;
    return `${first.protocol}://${host}:${first.port}`;
  };

  const getPreviewUrl = (): string => {
    const dn = domains?.find(d => d.id === formData.domainId)?.name || 'domain.com';
    return `${formData.subdomain === '@' ? dn : `${formData.subdomain}.${dn}`}${formData.pathPrefix || ''}`;
  };

  const handleCancel = () => {
    if (!confirmLeave()) return;
    clearDraft();
    if (returnTo) navigate(returnTo);
    else navigate('/services');
  };

  const handleDiscardDraft = () => {
    clearDraft();
    setFormData({ ...DEFAULT_FORM_DATA });
    setShowDraftBanner(false);
  };

  const handleResumeDraft = () => {
    const draft = loadDraft();
    if (draft) setFormData(draft);
    setShowDraftBanner(false);
  };

  const handleSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!validateAll()) return;
    setIsSubmitting(true);
    try {
      const domainId = formData.domainId;
      const svcData: Record<string, unknown> = {
        name: formData.name, description: formData.description,
        type: formData.routeType, protocol: formData.protocol,
        healthEndpoint: formData.healthEndpoint,
        healthCheckMethod: formData.healthCheckMethod,
        healthCheckInterval: formData.healthCheckInterval,
        environment: formData.environment,
        tags: formData.tags ? formData.tags.split(/[\s,]+/).map(x => x.trim()).filter(Boolean) : [],
        loadBalancer: formData.loadBalancer, lbStrategy: formData.lbStrategy,
        lbStickySessions: formData.lbStickySessions, lbCookieName: formData.lbCookieName || null,
        lbHealthCheck: formData.lbHealthCheck, lbHealthPath: formData.lbHealthPath || null,
        lbHealthInterval: formData.lbHealthInterval, lbHealthTimeout: formData.lbHealthTimeout,
        lbPassHostHeader: formData.lbPassHostHeader,
        insecureSkipVerify: formData.insecureSkipVerify,
      };
      svcData.backends = formData.backends
        .filter(b => (b.backendId || b.host.trim()) && b.port > 0)
        .map(b => b.backendId
          ? { backendId: b.backendId, port: b.port, protocol: b.protocol, weight: b.weight }
          : { host: b.host.trim(), port: b.port, protocol: b.protocol, weight: b.weight });

      const r = await createServiceMut.mutateAsync(svcData);
      const serviceId = (r as AxiosResponse<{ id: string }>).data.id;

      if (domainId && serviceId) {
        const rData: Record<string, unknown> = {
          name: `${formData.subdomain === '@' ? '' : formData.subdomain + '.'}${domains?.find(d => d.id === domainId)?.name} -> ${formData.name}`,
          domainId, serviceId, subdomain: formData.subdomain,
          pathPrefix: formData.routeType === 'HTTP' ? (formData.pathPrefix || null) : null,
          serviceUrl: getServiceUrl(), serviceName: formData.name, type: formData.routeType,
          tlsEnabled: formData.tlsEnabled, certResolver: formData.tlsEnabled ? 'letsencrypt' : null,
          websocket: formData.websocket, stripPrefix: formData.stripPrefix,
          passHostHeader: formData.passHostHeader,
          wafEnabled: formData.wafEnabled, wafMode: formData.wafMode, wafLevel: formData.wafLevel,
        };
        await createRouteMut.mutateAsync(rData);
      }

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
            <StepServiceInfo formData={formData} setFormData={setFormData} />
          </section>

          <section className="p-8 border-b border-border">
            <div className="mb-6">
              <div className="flex items-center gap-2 text-sm text-primary-400 uppercase tracking-wider font-semibold">
                <span className="w-6 h-6 rounded-full bg-primary-500/20 flex items-center justify-center text-xs">2</span>
                {t('services:wizard.stepDomainRoute')}
              </div>
            </div>
            <StepDomainRoute formData={formData} setFormData={setFormData} domains={domains} getPreviewUrl={getPreviewUrl} getServiceUrl={getServiceUrl} />
          </section>

          <section className="p-8 border-b border-border">
            <div className="mb-6">
              <div className="flex items-center gap-2 text-sm text-primary-400 uppercase tracking-wider font-semibold">
                <span className="w-6 h-6 rounded-full bg-primary-500/20 flex items-center justify-center text-xs">3</span>
                {t('services:wizard.stepOptions')}
              </div>
            </div>
            <StepOptions formData={formData} setFormData={setFormData} getPreviewUrl={getPreviewUrl} getServiceUrl={getServiceUrl} />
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
