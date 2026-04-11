import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { serviceApi, domainApi, routeApi } from '../services/api';
import {
  XMarkIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon,
  ServerIcon, GlobeAltIcon, CogIcon, ArrowPathIcon,
} from '@heroicons/react/24/outline';
import StepServiceInfo from './serviceWizard/StepServiceInfo';
import StepDomainRoute from './serviceWizard/StepDomainRoute';
import StepOptions from './serviceWizard/StepOptions';
import { DEFAULT_FORM_DATA, buildFormFromService } from './serviceWizard/wizardTypes';
import type { WizardFormData } from './serviceWizard/wizardTypes';
import type { Service, Domain } from '../types';
import type { AxiosError, AxiosResponse } from 'axios';

export type { WizardFormData } from './serviceWizard/wizardTypes';

interface ServiceWizardProps {
  isOpen: boolean;
  onClose: () => void;
  editingService?: Service | null;
}

interface StepDef {
  id: number;
  nameKey: string;
  icon: React.ComponentType<{ className?: string }>;
}

const STEPS: StepDef[] = [
  { id: 1, nameKey: 'wizard.stepService', icon: ServerIcon },
  { id: 2, nameKey: 'wizard.stepDomainRoute', icon: GlobeAltIcon },
  { id: 3, nameKey: 'wizard.stepOptions', icon: CogIcon },
];

export default function ServiceWizard({ isOpen, onClose, editingService = null }: ServiceWizardProps) {
  const { t } = useTranslation(['services', 'common']);
  const queryClient = useQueryClient();
  const [currentStep, setCurrentStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState<WizardFormData>({ ...DEFAULT_FORM_DATA });

  const { data: domains } = useQuery<Domain[]>({
    queryKey: ['domains'],
    queryFn: () => domainApi.getDomains().then((res: AxiosResponse) => res.data),
  });

  useEffect(() => {
    if (isOpen) {
      setFormData(editingService ? buildFormFromService(editingService) : { ...DEFAULT_FORM_DATA });
      setCurrentStep(1);
    }
  }, [isOpen, editingService]);

  const createServiceMut = useMutation({
    mutationFn: (data: Record<string, unknown>) => serviceApi.createService(data),
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('services:wizard.failedCreate')),
  });
  const updateServiceMut = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) => serviceApi.updateService(id, data),
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('services:wizard.failedUpdate')),
  });
  const createDomainMut = useMutation({
    mutationFn: (data: Record<string, unknown>) => domainApi.createDomain(data),
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('services:wizard.failedCreateDomain')),
  });
  const createRouteMut = useMutation({
    mutationFn: (data: Record<string, unknown>) => routeApi.createRoute(data),
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('services:wizard.failedCreateRoute')),
  });
  const updateRouteMut = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) => routeApi.updateRoute(id, data),
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('services:wizard.failedUpdateRoute')),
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
    // Preview URL for Route — when LB is enabled, use the first valid junction.
    // Since backends are now (backendId, port), we can't build a full URL without resolving the host.
    // Return the service-level protocol://host:port fallback (the actual routing uses the junction anyway).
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

  const handleSubmit = async (): Promise<void> => {
    if (!validateStep(currentStep)) return;
    setIsSubmitting(true);
    try {
      let serviceId = editingService?.id;
      let domainId = formData.domainId;
      const svcData: Record<string, unknown> = {
        name: formData.name, description: formData.description, protocol: formData.protocol,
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
      } else { svcData.host = formData.host; svcData.port = parseInt(String(formData.port), 10); }

      if (editingService) { await updateServiceMut.mutateAsync({ id: editingService.id, data: svcData }); }
      else { const r = await createServiceMut.mutateAsync(svcData); serviceId = (r as AxiosResponse<{ id: string }>).data.id; }

      if (formData.createNewDomain && formData.newDomainName.trim()) {
        const dData = { name: formData.newDomainName, provider: formData.newDomainProvider, certificateType: formData.newDomainName.endsWith('.local') ? 'MKCERT' : 'LETSENCRYPT' };
        const dr = await createDomainMut.mutateAsync(dData); domainId = (dr as AxiosResponse<{ id: string }>).data.id;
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
        const existing = editingService?.routes?.[0];
        if (existing) { await updateRouteMut.mutateAsync({ id: existing.id, data: rData }); }
        else { await createRouteMut.mutateAsync(rData); }
      }

      toast.success(editingService ? t('services:wizard.serviceUpdated') : t('services:wizard.serviceCreated'));
      ['services', 'domains', 'routes', 'pending-changes'].forEach(k => queryClient.invalidateQueries({ queryKey: [k] }));
      onClose();
    } catch (error) { console.error('[ServiceWizard] submission error:', error); }
    finally { setIsSubmitting(false); }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-surface-overlay flex items-center justify-center z-50">
      <div className="bg-surface-secondary rounded-xl w-full max-w-2xl border border-border max-h-[90vh] overflow-hidden flex flex-col">
        <div className="p-6 border-b border-border">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold text-content-primary">{editingService ? t('services:wizard.editService') : t('services:wizard.newService')}</h2>
            <button onClick={onClose} className="p-1 text-content-secondary hover:text-content-primary"><XMarkIcon className="h-6 w-6" /></button>
          </div>
          <div className="flex items-center justify-between">
            {STEPS.map((step, idx) => {
              const Icon = step.icon; const done = currentStep > step.id; const cur = currentStep === step.id;
              return (
                <div key={step.id} className="flex items-center">
                  <button onClick={() => { if (done || cur) setCurrentStep(step.id); }} disabled={!done && !cur}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-colors ${cur ? 'bg-primary-600 text-content-primary' : done ? 'bg-green-600/20 text-green-400 hover:bg-green-600/30' : 'bg-surface-tertiary text-content-muted'}`}>
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center ${done ? 'bg-green-500' : cur ? 'bg-primary-500' : 'bg-border-secondary'}`}>
                      {done ? <CheckIcon className="h-4 w-4 text-content-primary" /> : <span className="text-xs text-content-primary">{step.id}</span>}
                    </div>
                    <span className="hidden sm:inline text-sm font-medium">{t(`services:${step.nameKey}`)}</span>
                  </button>
                  {idx < STEPS.length - 1 && <div className={`w-8 h-0.5 mx-2 ${done ? 'bg-green-500' : 'bg-border-secondary'}`} />}
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {currentStep === 1 && <StepServiceInfo formData={formData} setFormData={setFormData} />}
          {currentStep === 2 && <StepDomainRoute formData={formData} setFormData={setFormData} domains={domains} getPreviewUrl={getPreviewUrl} getServiceUrl={getServiceUrl} />}
          {currentStep === 3 && <StepOptions formData={formData} setFormData={setFormData} getPreviewUrl={getPreviewUrl} getServiceUrl={getServiceUrl} />}
        </div>

        <div className="p-6 border-t border-border flex justify-between">
          <button onClick={currentStep === 1 ? onClose : () => setCurrentStep(p => Math.max(p - 1, 1))} className="flex items-center px-4 py-2 text-content-secondary hover:text-content-primary transition-colors">
            <ChevronLeftIcon className="h-5 w-5 mr-1" />{currentStep === 1 ? t('common:cancel') : t('services:wizard.previous')}
          </button>
          {currentStep < 3 ? (
            <button onClick={() => { if (validateStep(currentStep)) setCurrentStep(p => Math.min(p + 1, 3)); }} className="flex items-center px-6 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white">
              {t('services:wizard.next')}<ChevronRightIcon className="h-5 w-5 ml-1" />
            </button>
          ) : (
            <button onClick={handleSubmit} disabled={isSubmitting} className="flex items-center px-6 py-2 bg-green-600 rounded-lg hover:bg-green-700 transition-colors text-white disabled:opacity-50">
              {isSubmitting ? <><ArrowPathIcon className="h-5 w-5 mr-2 animate-spin" />{t('common:creating')}</> : <><CheckIcon className="h-5 w-5 mr-2" />{editingService ? t('common:update') : t('services:wizard.createService')}</>}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
