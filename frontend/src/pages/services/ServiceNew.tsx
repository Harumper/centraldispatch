import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { serviceApi, domainApi, routeApi } from '../../services/api';
import {
  ArrowLeftIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon,
  ServerIcon, GlobeAltIcon, CogIcon, ArrowPathIcon,
} from '@heroicons/react/24/outline';
import StepServiceInfo from '../../components/serviceWizard/StepServiceInfo';
import StepDomainRoute from '../../components/serviceWizard/StepDomainRoute';
import StepOptions from '../../components/serviceWizard/StepOptions';
import { DEFAULT_FORM_DATA } from '../../components/serviceWizard/wizardTypes';
import type { WizardFormData } from '../../components/serviceWizard/wizardTypes';
import type { Domain } from '../../types';
import type { AxiosError, AxiosResponse } from 'axios';

/** sessionStorage keys so the wizard state survives a trip to /backends/new. */
const SS_FORM = 'serviceNew.formData';
const SS_STEP = 'serviceNew.currentStep';

const STEPS = [
  { id: 1, nameKey: 'wizard.stepService', icon: ServerIcon },
  { id: 2, nameKey: 'wizard.stepDomainRoute', icon: GlobeAltIcon },
  { id: 3, nameKey: 'wizard.stepOptions', icon: CogIcon },
];

function loadPersistedForm(): { formData: WizardFormData; currentStep: number } {
  // Only resume the persisted form if we're coming back from /backends/new
  // (BackendSelector left a pendingBackendId flag). Otherwise start fresh.
  const resuming = !!sessionStorage.getItem('pendingBackendId');
  if (!resuming) {
    sessionStorage.removeItem(SS_FORM);
    sessionStorage.removeItem(SS_STEP);
    return { formData: { ...DEFAULT_FORM_DATA }, currentStep: 1 };
  }
  try {
    const raw = sessionStorage.getItem(SS_FORM);
    const stepRaw = sessionStorage.getItem(SS_STEP);
    if (raw) {
      const formData = JSON.parse(raw) as WizardFormData;
      const currentStep = stepRaw ? parseInt(stepRaw, 10) || 1 : 1;
      return { formData, currentStep };
    }
  } catch { /* ignore */ }
  return { formData: { ...DEFAULT_FORM_DATA }, currentStep: 1 };
}

function clearPersistedForm(): void {
  sessionStorage.removeItem(SS_FORM);
  sessionStorage.removeItem(SS_STEP);
}

export default function ServiceNew() {
  const { t } = useTranslation(['services', 'common']);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get('returnTo');

  const initial = loadPersistedForm();
  const [currentStep, setCurrentStep] = useState(initial.currentStep);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState<WizardFormData>(initial.formData);

  // Persist wizard state on every change so BackendSelector-triggered
  // navigation to /backends/new doesn't lose it.
  useEffect(() => {
    sessionStorage.setItem(SS_FORM, JSON.stringify(formData));
  }, [formData]);

  useEffect(() => {
    sessionStorage.setItem(SS_STEP, String(currentStep));
  }, [currentStep]);

  const { data: domains } = useQuery<Domain[]>({
    queryKey: ['domains'],
    queryFn: () => domainApi.getDomains().then((res: AxiosResponse) => res.data),
  });

  const createServiceMut = useMutation({
    mutationFn: (data: Record<string, unknown>) => serviceApi.createService(data),
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('services:wizard.failedCreate')),
  });
  const createDomainMut = useMutation({
    mutationFn: (data: Record<string, unknown>) => domainApi.createDomain(data),
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('services:wizard.failedCreateDomain')),
  });
  const createRouteMut = useMutation({
    mutationFn: (data: Record<string, unknown>) => routeApi.createRoute(data),
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('services:wizard.failedCreateRoute')),
  });

  const validateStep = (step: number): boolean => {
    if (step === 1) {
      if (!formData.name.trim()) { toast.error(t('services:wizard.nameRequired')); return false; }
      if (!formData.loadBalancer && !formData.host.trim()) { toast.error(t('services:wizard.hostRequired')); return false; }
      if (formData.loadBalancer && formData.backends.filter(b => b.backendId && b.port > 0).length === 0) {
        toast.error(t('services:wizard.backendUrlRequired')); return false;
      }
    }
    if (step === 2 && formData.createNewDomain && !formData.newDomainName.trim()) {
      toast.error(t('services:wizard.newDomainRequired')); return false;
    }
    return true;
  };

  const getServiceUrl = (): string => {
    if (formData.loadBalancer && formData.backends.length > 0) {
      const first = formData.backends.find(b => b.backendId && b.port > 0);
      if (first) return `${first.protocol}://resolved-at-apply:${first.port}`;
    }
    return `${formData.protocol}://${formData.host}:${formData.port}`;
  };

  const getPreviewUrl = (): string => {
    const dn = formData.createNewDomain ? formData.newDomainName : domains?.find(d => d.id === formData.domainId)?.name || 'domain.com';
    return `${formData.subdomain === '@' ? dn : `${formData.subdomain}.${dn}`}${formData.pathPrefix || ''}`;
  };

  const handleCancel = () => {
    clearPersistedForm();
    if (returnTo) navigate(returnTo);
    else navigate('/services');
  };

  const handleSubmit = async (): Promise<void> => {
    if (!validateStep(currentStep)) return;
    setIsSubmitting(true);
    try {
      let domainId = formData.domainId;
      const svcData: Record<string, unknown> = {
        name: formData.name, description: formData.description,
        type: formData.routeType, protocol: formData.protocol,
        healthEndpoint: formData.healthEndpoint, environment: formData.environment,
        tags: formData.tags ? formData.tags.split(',').map(t => t.trim()).filter(Boolean) : [],
        loadBalancer: formData.loadBalancer, lbStrategy: formData.lbStrategy,
        lbStickySessions: formData.lbStickySessions, lbCookieName: formData.lbCookieName || null,
        lbHealthCheck: formData.lbHealthCheck, lbHealthPath: formData.lbHealthPath || null,
        lbHealthInterval: formData.lbHealthInterval, lbHealthTimeout: formData.lbHealthTimeout,
        lbPassHostHeader: formData.lbPassHostHeader,
      };
      if (formData.loadBalancer) {
        svcData.backends = formData.backends
          .filter(b => b.backendId && b.port > 0)
          .map(b => ({ backendId: b.backendId, port: b.port, protocol: b.protocol, weight: b.weight }));
      } else {
        svcData.host = formData.host;
        svcData.port = parseInt(String(formData.port), 10);
      }

      const r = await createServiceMut.mutateAsync(svcData);
      const serviceId = (r as AxiosResponse<{ id: string }>).data.id;

      if (formData.createNewDomain && formData.newDomainName.trim()) {
        const dData = {
          name: formData.newDomainName,
          provider: formData.newDomainProvider,
          certificateType: formData.newDomainName.endsWith('.local') ? 'MKCERT' : 'LETSENCRYPT',
        };
        const dr = await createDomainMut.mutateAsync(dData);
        domainId = (dr as AxiosResponse<{ id: string }>).data.id;
      }

      if (domainId && serviceId) {
        const rData: Record<string, unknown> = {
          name: `${formData.subdomain === '@' ? '' : formData.subdomain + '.'}${formData.createNewDomain ? formData.newDomainName : domains?.find(d => d.id === domainId)?.name} -> ${formData.name}`,
          domainId, serviceId, subdomain: formData.subdomain,
          pathPrefix: formData.routeType === 'HTTP' ? (formData.pathPrefix || null) : null,
          serviceUrl: getServiceUrl(), serviceName: formData.name, type: formData.routeType,
          tlsEnabled: formData.tlsEnabled, certResolver: formData.tlsEnabled ? 'letsencrypt' : null,
          websocket: formData.websocket, stripPrefix: formData.stripPrefix,
          wafEnabled: formData.wafEnabled, wafMode: formData.wafMode, wafLevel: formData.wafLevel,
        };
        await createRouteMut.mutateAsync(rData);
      }

      toast.success(t('services:wizard.serviceCreated'));
      ['services', 'domains', 'routes', 'pending-changes', 'backends'].forEach(k => queryClient.invalidateQueries({ queryKey: [k] }));
      clearPersistedForm();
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
      <button onClick={handleCancel}
        className="flex items-center gap-2 text-content-secondary hover:text-content-primary mb-6">
        <ArrowLeftIcon className="h-4 w-4" />
        Back
      </button>

      <div className="flex items-center gap-4 mb-8">
        <div className="p-4 rounded-xl bg-orange-500/20">
          <ServerIcon className="h-8 w-8 text-orange-400" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-content-primary">{t('services:wizard.newService')}</h1>
          <p className="text-content-secondary mt-1">
            Configure a service, its routing and options in three steps.
          </p>
        </div>
      </div>

      <div className="bg-surface-secondary rounded-xl border border-border overflow-hidden flex flex-col">
        {/* Steps header */}
        <div className="p-6 border-b border-border">
          <div className="flex items-center justify-between">
            {STEPS.map((step, idx) => {
              const Icon = step.icon;
              const done = currentStep > step.id;
              const cur = currentStep === step.id;
              return (
                <div key={step.id} className="flex items-center flex-1">
                  <button
                    onClick={() => { if (done || cur) setCurrentStep(step.id); }}
                    disabled={!done && !cur}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-colors ${
                      cur ? 'bg-primary-600 text-content-primary' :
                      done ? 'bg-green-600/20 text-green-400 hover:bg-green-600/30' :
                      'bg-surface-tertiary text-content-muted'
                    }`}
                  >
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center ${
                      done ? 'bg-green-500' : cur ? 'bg-primary-500' : 'bg-border-secondary'
                    }`}>
                      {done ? <CheckIcon className="h-4 w-4 text-content-primary" /> : <Icon className="h-3.5 w-3.5 text-content-primary" />}
                    </div>
                    <span className="hidden sm:inline text-sm font-medium">{t(`services:${step.nameKey}`)}</span>
                  </button>
                  {idx < STEPS.length - 1 && <div className={`flex-1 h-0.5 mx-2 ${done ? 'bg-green-500' : 'bg-border-secondary'}`} />}
                </div>
              );
            })}
          </div>
        </div>

        {/* Step body */}
        <div className="p-6">
          {currentStep === 1 && <StepServiceInfo formData={formData} setFormData={setFormData} />}
          {currentStep === 2 && <StepDomainRoute formData={formData} setFormData={setFormData} domains={domains} getPreviewUrl={getPreviewUrl} getServiceUrl={getServiceUrl} />}
          {currentStep === 3 && <StepOptions formData={formData} setFormData={setFormData} getPreviewUrl={getPreviewUrl} getServiceUrl={getServiceUrl} />}
        </div>

        {/* Step footer */}
        <div className="p-6 border-t border-border flex justify-between">
          <button
            onClick={currentStep === 1 ? handleCancel : () => setCurrentStep((p) => Math.max(p - 1, 1))}
            className="flex items-center px-4 py-2 text-content-secondary hover:text-content-primary transition-colors"
          >
            <ChevronLeftIcon className="h-5 w-5 mr-1" />
            {currentStep === 1 ? t('common:cancel') : t('services:wizard.previous')}
          </button>
          {currentStep < 3 ? (
            <button
              onClick={() => { if (validateStep(currentStep)) setCurrentStep((p) => Math.min(p + 1, 3)); }}
              className="flex items-center px-6 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white"
            >
              {t('services:wizard.next')}<ChevronRightIcon className="h-5 w-5 ml-1" />
            </button>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={isSubmitting}
              className="flex items-center px-6 py-2 bg-green-600 rounded-lg hover:bg-green-700 transition-colors text-white disabled:opacity-50"
            >
              {isSubmitting ? (
                <><ArrowPathIcon className="h-5 w-5 mr-2 animate-spin" />{t('common:creating')}</>
              ) : (
                <><CheckIcon className="h-5 w-5 mr-2" />{t('services:wizard.createService')}</>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
