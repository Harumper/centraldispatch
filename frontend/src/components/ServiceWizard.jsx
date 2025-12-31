import { useState, useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { serviceApi, domainApi, routeApi } from '../services/api';
import {
  XMarkIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ServerIcon,
  GlobeAltIcon,
  CogIcon,
  ScaleIcon,
  PlusIcon,
  TrashIcon,
  ArrowPathIcon,
} from '@heroicons/react/24/outline';

const STEPS = [
  { id: 1, name: 'Service', icon: ServerIcon, description: 'Informations du service' },
  { id: 2, name: 'Domaine & Route', icon: GlobeAltIcon, description: 'Configuration du domaine' },
  { id: 3, name: 'Options', icon: CogIcon, description: 'Options avancees' },
];

export default function ServiceWizard({ isOpen, onClose, editingService = null }) {
  const queryClient = useQueryClient();
  const [currentStep, setCurrentStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form data for all steps
  const [formData, setFormData] = useState({
    // Step 1: Service
    name: '',
    description: '',
    loadBalancer: false,
    host: '',
    port: 80,
    protocol: 'http',
    lbStrategy: 'ROUND_ROBIN',
    backends: [{ url: '', weight: 1 }],
    lbStickySessions: false,
    lbCookieName: '',
    lbHealthCheck: true,
    lbHealthPath: '/health',
    lbHealthInterval: '10s',
    lbHealthTimeout: '3s',
    lbPassHostHeader: true,
    // Step 2: Domain & Route
    domainId: '',
    createNewDomain: false,
    newDomainName: '',
    newDomainProvider: 'MANUAL',
    subdomain: '@',
    pathPrefix: '',
    routeType: 'HTTP',
    // Step 3: Options
    tlsEnabled: true,
    wafEnabled: false,
    wafMode: 'BLOCK',
    wafLevel: 'MEDIUM',
    websocket: false,
    stripPrefix: false,
    environment: '',
    tags: '',
    healthEndpoint: '',
  });

  // Fetch domains for step 2
  const { data: domains } = useQuery({
    queryKey: ['domains'],
    queryFn: () => domainApi.getDomains().then((res) => res.data),
  });

  // Reset form when modal opens/closes or editingService changes
  useEffect(() => {
    if (isOpen) {
      if (editingService) {
        // Pre-fill form with existing service data
        setFormData({
          name: editingService.name || '',
          description: editingService.description || '',
          loadBalancer: editingService.loadBalancer || false,
          host: editingService.host || '',
          port: editingService.port || 80,
          protocol: editingService.protocol || 'http',
          lbStrategy: editingService.lbStrategy || 'ROUND_ROBIN',
          backends: editingService.backends?.length > 0
            ? editingService.backends.map(b => ({ url: b.url, weight: b.weight || 1 }))
            : [{ url: '', weight: 1 }],
          lbStickySessions: editingService.lbStickySessions || false,
          lbCookieName: editingService.lbCookieName || '',
          lbHealthCheck: editingService.lbHealthCheck !== false,
          lbHealthPath: editingService.lbHealthPath || '/health',
          lbHealthInterval: editingService.lbHealthInterval || '10s',
          lbHealthTimeout: editingService.lbHealthTimeout || '3s',
          lbPassHostHeader: editingService.lbPassHostHeader !== false,
          // Step 2 - pre-fill if service has routes
          domainId: editingService.routes?.[0]?.domainId || '',
          createNewDomain: false,
          newDomainName: '',
          newDomainProvider: 'MANUAL',
          subdomain: editingService.routes?.[0]?.subdomain || '@',
          pathPrefix: editingService.routes?.[0]?.pathPrefix || '',
          routeType: editingService.routes?.[0]?.type || 'HTTP',
          // Step 3
          tlsEnabled: editingService.routes?.[0]?.tlsEnabled !== false,
          wafEnabled: editingService.routes?.[0]?.wafEnabled || false,
          wafMode: editingService.routes?.[0]?.wafMode || 'BLOCK',
          wafLevel: editingService.routes?.[0]?.wafLevel || 'MEDIUM',
          websocket: editingService.routes?.[0]?.websocket || false,
          stripPrefix: editingService.routes?.[0]?.stripPrefix || false,
          environment: editingService.environment || '',
          tags: editingService.tags?.join(', ') || '',
          healthEndpoint: editingService.healthEndpoint || '',
        });
        setCurrentStep(1);
      } else {
        // Reset form for new service
        setFormData({
          name: '',
          description: '',
          loadBalancer: false,
          host: '',
          port: 80,
          protocol: 'http',
          lbStrategy: 'ROUND_ROBIN',
          backends: [{ url: '', weight: 1 }],
          lbStickySessions: false,
          lbCookieName: '',
          lbHealthCheck: true,
          lbHealthPath: '/health',
          lbHealthInterval: '10s',
          lbHealthTimeout: '3s',
          lbPassHostHeader: true,
          domainId: '',
          createNewDomain: false,
          newDomainName: '',
          newDomainProvider: 'MANUAL',
          subdomain: '@',
          pathPrefix: '',
          routeType: 'HTTP',
          tlsEnabled: true,
          wafEnabled: false,
          wafMode: 'BLOCK',
          wafLevel: 'MEDIUM',
          websocket: false,
          stripPrefix: false,
          environment: '',
          tags: '',
          healthEndpoint: '',
        });
        setCurrentStep(1);
      }
    }
  }, [isOpen, editingService]);

  // Mutations
  const createServiceMutation = useMutation({
    mutationFn: (data) => serviceApi.createService(data),
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to create service');
    },
  });

  const updateServiceMutation = useMutation({
    mutationFn: ({ id, data }) => serviceApi.updateService(id, data),
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to update service');
    },
  });

  const createDomainMutation = useMutation({
    mutationFn: (data) => domainApi.createDomain(data),
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to create domain');
    },
  });

  const createRouteMutation = useMutation({
    mutationFn: (data) => routeApi.createRoute(data),
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to create route');
    },
  });

  const updateRouteMutation = useMutation({
    mutationFn: ({ id, data }) => routeApi.updateRoute(id, data),
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to update route');
    },
  });

  // Validation for each step
  const validateStep = (step) => {
    switch (step) {
      case 1:
        if (!formData.name.trim()) {
          toast.error('Service name is required');
          return false;
        }
        if (!formData.loadBalancer && !formData.host.trim()) {
          toast.error('Host is required');
          return false;
        }
        if (formData.loadBalancer) {
          const validBackends = formData.backends.filter(b => b.url.trim());
          if (validBackends.length === 0) {
            toast.error('At least one backend URL is required');
            return false;
          }
        }
        return true;
      case 2:
        if (!formData.domainId && !formData.createNewDomain) {
          // Domain is optional - can create service without route
          return true;
        }
        if (formData.createNewDomain && !formData.newDomainName.trim()) {
          toast.error('New domain name is required');
          return false;
        }
        return true;
      case 3:
        return true;
      default:
        return true;
    }
  };

  // Navigation
  const goToNextStep = () => {
    if (validateStep(currentStep)) {
      setCurrentStep((prev) => Math.min(prev + 1, 3));
    }
  };

  const goToPrevStep = () => {
    setCurrentStep((prev) => Math.max(prev - 1, 1));
  };

  // Build service URL from form data
  const getServiceUrl = () => {
    if (formData.loadBalancer && formData.backends.length > 0) {
      const firstBackend = formData.backends.find(b => b.url.trim());
      return firstBackend?.url || '';
    }
    return `${formData.protocol}://${formData.host}:${formData.port}`;
  };

  // Get preview URL
  const getPreviewUrl = () => {
    const domainName = formData.createNewDomain
      ? formData.newDomainName
      : domains?.find(d => d.id === formData.domainId)?.name || 'domain.com';

    const fullDomain = formData.subdomain === '@'
      ? domainName
      : `${formData.subdomain}.${domainName}`;

    return `${fullDomain}${formData.pathPrefix || ''}`;
  };

  // Submit the entire wizard
  const handleSubmit = async () => {
    if (!validateStep(currentStep)) return;

    setIsSubmitting(true);
    try {
      let serviceId = editingService?.id;
      let domainId = formData.domainId;

      // Step 1: Create/Update Service
      const serviceData = {
        name: formData.name,
        description: formData.description,
        protocol: formData.protocol,
        healthEndpoint: formData.healthEndpoint,
        environment: formData.environment,
        tags: formData.tags
          ? formData.tags.split(',').map((t) => t.trim()).filter(Boolean)
          : [],
        loadBalancer: formData.loadBalancer,
        lbStrategy: formData.lbStrategy,
        lbStickySessions: formData.lbStickySessions,
        lbCookieName: formData.lbCookieName || null,
        lbHealthCheck: formData.lbHealthCheck,
        lbHealthPath: formData.lbHealthPath || null,
        lbHealthInterval: formData.lbHealthInterval,
        lbHealthTimeout: formData.lbHealthTimeout,
        lbPassHostHeader: formData.lbPassHostHeader,
      };

      if (formData.loadBalancer) {
        serviceData.backends = formData.backends.filter(b => b.url.trim());
      } else {
        serviceData.host = formData.host;
        serviceData.port = parseInt(formData.port, 10);
      }

      if (editingService) {
        await updateServiceMutation.mutateAsync({ id: editingService.id, data: serviceData });
      } else {
        const serviceResponse = await createServiceMutation.mutateAsync(serviceData);
        serviceId = serviceResponse.data.id;
      }

      // Step 2: Create Domain if needed
      if (formData.createNewDomain && formData.newDomainName.trim()) {
        const domainData = {
          name: formData.newDomainName,
          provider: formData.newDomainProvider,
          certificateType: formData.newDomainName.endsWith('.local') ? 'MKCERT' : 'LETSENCRYPT',
        };
        const domainResponse = await createDomainMutation.mutateAsync(domainData);
        domainId = domainResponse.data.id;
      }

      // Step 3: Create/Update Route if domain selected
      if (domainId && serviceId) {
        const routeData = {
          name: `${formData.subdomain === '@' ? '' : formData.subdomain + '.'}${formData.createNewDomain ? formData.newDomainName : domains?.find(d => d.id === domainId)?.name} -> ${formData.name}`,
          domainId,
          serviceId,
          subdomain: formData.subdomain,
          pathPrefix: formData.routeType === 'HTTP' ? (formData.pathPrefix || null) : null,
          serviceUrl: getServiceUrl(),
          serviceName: formData.name,
          type: formData.routeType,
          tlsEnabled: formData.tlsEnabled,
          certResolver: formData.tlsEnabled ? 'letsencrypt' : null,
          websocket: formData.websocket,
          stripPrefix: formData.stripPrefix,
          wafEnabled: formData.wafEnabled,
          wafMode: formData.wafMode,
          wafLevel: formData.wafLevel,
        };

        // Check if editing and route exists
        const existingRoute = editingService?.routes?.[0];
        if (existingRoute) {
          await updateRouteMutation.mutateAsync({ id: existingRoute.id, data: routeData });
        } else {
          await createRouteMutation.mutateAsync(routeData);
        }
      }

      // Success
      toast.success(editingService ? 'Service updated successfully' : 'Service created successfully');
      queryClient.invalidateQueries(['services']);
      queryClient.invalidateQueries(['domains']);
      queryClient.invalidateQueries(['routes']);
      queryClient.invalidateQueries(['pending-changes']);
      onClose();
    } catch (error) {
      console.error('Wizard submission error:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-gray-800 rounded-xl w-full max-w-2xl border border-gray-700 max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header with Steps */}
        <div className="p-6 border-b border-gray-700">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold text-white">
              {editingService ? 'Edit Service' : 'New Service'}
            </h2>
            <button
              onClick={onClose}
              className="p-1 text-gray-400 hover:text-white"
            >
              <XMarkIcon className="h-6 w-6" />
            </button>
          </div>

          {/* Steps indicator */}
          <div className="flex items-center justify-between">
            {STEPS.map((step, index) => {
              const StepIcon = step.icon;
              const isCompleted = currentStep > step.id;
              const isCurrent = currentStep === step.id;

              return (
                <div key={step.id} className="flex items-center">
                  <button
                    onClick={() => {
                      if (isCompleted || isCurrent) {
                        setCurrentStep(step.id);
                      }
                    }}
                    disabled={!isCompleted && !isCurrent}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-colors ${
                      isCurrent
                        ? 'bg-primary-600 text-white'
                        : isCompleted
                          ? 'bg-green-600/20 text-green-400 hover:bg-green-600/30'
                          : 'bg-gray-700 text-gray-500'
                    }`}
                  >
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center ${
                      isCompleted ? 'bg-green-500' : isCurrent ? 'bg-primary-500' : 'bg-gray-600'
                    }`}>
                      {isCompleted ? (
                        <CheckIcon className="h-4 w-4 text-white" />
                      ) : (
                        <span className="text-xs text-white">{step.id}</span>
                      )}
                    </div>
                    <span className="hidden sm:inline text-sm font-medium">{step.name}</span>
                  </button>
                  {index < STEPS.length - 1 && (
                    <div className={`w-8 h-0.5 mx-2 ${
                      isCompleted ? 'bg-green-500' : 'bg-gray-600'
                    }`} />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* Step 1: Service Info */}
          {currentStep === 1 && (
            <div className="space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-1">Name *</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="My Backend Service"
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                />
              </div>

              <div>
                <label className="block text-sm text-gray-400 mb-1">Description</label>
                <input
                  type="text"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Optional description"
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                />
              </div>

              {/* Load Balancer Toggle */}
              <div className="p-4 bg-gray-900/50 rounded-lg border border-gray-700">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.loadBalancer}
                    onChange={(e) => setFormData({ ...formData, loadBalancer: e.target.checked })}
                    className="rounded bg-gray-700 border-gray-600 text-purple-500 focus:ring-purple-500"
                  />
                  <div className="flex items-center gap-2">
                    <ScaleIcon className="h-5 w-5 text-purple-400" />
                    <span className="text-white font-medium">Enable Load Balancer</span>
                  </div>
                </label>
                <p className="text-xs text-gray-500 mt-2 ml-7">
                  Distribute traffic across multiple backend servers
                </p>
              </div>

              {/* Single Backend Mode */}
              {!formData.loadBalancer && (
                <div className="grid grid-cols-3 gap-4">
                  <div className="col-span-2">
                    <label className="block text-sm text-gray-400 mb-1">Host/IP *</label>
                    <input
                      type="text"
                      value={formData.host}
                      onChange={(e) => setFormData({ ...formData, host: e.target.value })}
                      placeholder="192.168.1.100 or hostname"
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">Port *</label>
                    <input
                      type="number"
                      value={formData.port}
                      onChange={(e) => setFormData({ ...formData, port: e.target.value })}
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    />
                  </div>
                </div>
              )}

              {/* Load Balancer Configuration */}
              {formData.loadBalancer && (
                <div className="space-y-4 p-4 bg-purple-500/10 border border-purple-500/30 rounded-lg">
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">Strategy</label>
                    <select
                      value={formData.lbStrategy}
                      onChange={(e) => setFormData({ ...formData, lbStrategy: e.target.value })}
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-purple-500"
                    >
                      <option value="ROUND_ROBIN">Round Robin</option>
                      <option value="WEIGHTED">Weighted</option>
                      <option value="FAILOVER">Failover</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm text-gray-400 mb-2">Backend Servers *</label>
                    <div className="space-y-2">
                      {formData.backends.map((backend, index) => (
                        <div key={index} className="flex gap-2">
                          <input
                            type="text"
                            value={backend.url}
                            onChange={(e) => {
                              const newBackends = [...formData.backends];
                              newBackends[index].url = e.target.value;
                              setFormData({ ...formData, backends: newBackends });
                            }}
                            placeholder="http://server:8080"
                            className="flex-1 px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm focus:outline-none focus:border-purple-500"
                          />
                          {formData.lbStrategy === 'WEIGHTED' && (
                            <input
                              type="number"
                              value={backend.weight}
                              onChange={(e) => {
                                const newBackends = [...formData.backends];
                                newBackends[index].weight = parseInt(e.target.value, 10) || 1;
                                setFormData({ ...formData, backends: newBackends });
                              }}
                              min="1"
                              max="100"
                              className="w-20 px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm focus:outline-none focus:border-purple-500"
                              title="Weight"
                            />
                          )}
                          {formData.backends.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const newBackends = formData.backends.filter((_, i) => i !== index);
                                setFormData({ ...formData, backends: newBackends });
                              }}
                              className="p-2 text-red-400 hover:bg-red-500/20 rounded-lg"
                            >
                              <TrashIcon className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFormData({
                          ...formData,
                          backends: [...formData.backends, { url: '', weight: 1 }]
                        });
                      }}
                      className="mt-2 flex items-center gap-1 text-sm text-purple-400 hover:text-purple-300"
                    >
                      <PlusIcon className="h-4 w-4" /> Add Backend
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.lbStickySessions}
                        onChange={(e) => setFormData({ ...formData, lbStickySessions: e.target.checked })}
                        className="rounded bg-gray-700 border-gray-600 text-purple-500 focus:ring-purple-500"
                      />
                      <span className="text-sm text-gray-300">Sticky Sessions</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.lbHealthCheck}
                        onChange={(e) => setFormData({ ...formData, lbHealthCheck: e.target.checked })}
                        className="rounded bg-gray-700 border-gray-600 text-purple-500 focus:ring-purple-500"
                      />
                      <span className="text-sm text-gray-300">Health Check</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.lbPassHostHeader}
                        onChange={(e) => setFormData({ ...formData, lbPassHostHeader: e.target.checked })}
                        className="rounded bg-gray-700 border-gray-600 text-purple-500 focus:ring-purple-500"
                      />
                      <span className="text-sm text-gray-300">Pass Host Header</span>
                    </label>
                  </div>
                </div>
              )}

              {/* Protocol */}
              <div>
                <label className="block text-sm text-gray-400 mb-1">Backend Protocol</label>
                <select
                  value={formData.protocol}
                  onChange={(e) => setFormData({ ...formData, protocol: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                >
                  <option value="http">HTTP</option>
                  <option value="https">HTTPS</option>
                  <option value="h2c">H2C (HTTP/2 sans TLS)</option>
                  <option value="tcp">TCP</option>
                  <option value="udp">UDP</option>
                </select>
              </div>
            </div>
          )}

          {/* Step 2: Domain & Route */}
          {currentStep === 2 && (
            <div className="space-y-4">
              <div className="p-4 bg-gray-900/50 rounded-lg border border-gray-700">
                <p className="text-sm text-gray-400 mb-3">
                  Associer ce service a un domaine pour creer une route.
                  <span className="text-gray-500"> (Optionnel - peut etre fait plus tard)</span>
                </p>

                {/* Domain Selection */}
                <div className="space-y-3">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      checked={!formData.createNewDomain}
                      onChange={() => setFormData({ ...formData, createNewDomain: false })}
                      className="text-primary-500 focus:ring-primary-500"
                    />
                    <span className="text-white">Utiliser un domaine existant</span>
                  </label>

                  {!formData.createNewDomain && (
                    <select
                      value={formData.domainId}
                      onChange={(e) => setFormData({ ...formData, domainId: e.target.value })}
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    >
                      <option value="">-- Aucun domaine (service sans route) --</option>
                      {domains?.map((domain) => (
                        <option key={domain.id} value={domain.id}>
                          {domain.name} ({domain.provider})
                        </option>
                      ))}
                    </select>
                  )}

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      checked={formData.createNewDomain}
                      onChange={() => setFormData({ ...formData, createNewDomain: true, domainId: '' })}
                      className="text-primary-500 focus:ring-primary-500"
                    />
                    <span className="text-white">Creer un nouveau domaine</span>
                  </label>

                  {formData.createNewDomain && (
                    <div className="space-y-3 pl-6">
                      <input
                        type="text"
                        value={formData.newDomainName}
                        onChange={(e) => setFormData({ ...formData, newDomainName: e.target.value })}
                        placeholder="example.com"
                        className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                      />
                      <select
                        value={formData.newDomainProvider}
                        onChange={(e) => setFormData({ ...formData, newDomainProvider: e.target.value })}
                        className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                      >
                        <option value="MANUAL">Manual</option>
                        <option value="OVH">OVH</option>
                        <option value="CLOUDFLARE">Cloudflare</option>
                        <option value="LOCAL">Local (.local, .test)</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>

              {/* Route Configuration - only show if domain selected */}
              {(formData.domainId || formData.createNewDomain) && (
                <div className="space-y-4">
                  <h3 className="text-white font-medium">Configuration de la route</h3>

                  {/* Route Type */}
                  <div>
                    <label className="block text-sm text-gray-400 mb-2">Type de route</label>
                    <div className="flex gap-2">
                      {['HTTP', 'TCP', 'UDP'].map((type) => (
                        <button
                          key={type}
                          type="button"
                          onClick={() => setFormData({ ...formData, routeType: type })}
                          className={`flex-1 px-4 py-2 rounded-lg border transition-colors ${
                            formData.routeType === type
                              ? 'bg-primary-600 border-primary-500 text-white'
                              : 'bg-gray-700 border-gray-600 text-gray-400 hover:border-gray-500'
                          }`}
                        >
                          {type}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Subdomain */}
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">Sous-domaine</label>
                    <input
                      type="text"
                      value={formData.subdomain}
                      onChange={(e) => setFormData({ ...formData, subdomain: e.target.value })}
                      placeholder="@ pour la racine, ou api, www, etc."
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Utilisez @ pour le domaine racine
                    </p>
                  </div>

                  {/* Path Prefix (HTTP only) */}
                  {formData.routeType === 'HTTP' && (
                    <div>
                      <label className="block text-sm text-gray-400 mb-1">Path Prefix (optionnel)</label>
                      <input
                        type="text"
                        value={formData.pathPrefix}
                        onChange={(e) => setFormData({ ...formData, pathPrefix: e.target.value })}
                        placeholder="/api, /v1, etc."
                        className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                      />
                    </div>
                  )}

                  {/* Preview */}
                  <div className="p-4 bg-gray-900 rounded-lg">
                    <p className="text-xs text-gray-500 mb-2">Preview</p>
                    <div className="flex items-center gap-2">
                      <span className="text-cyan-400 font-mono">
                        {getPreviewUrl()}
                      </span>
                      <span className="text-gray-500">→</span>
                      <span className="text-orange-400 font-mono text-sm">
                        {getServiceUrl()}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Step 3: Options */}
          {currentStep === 3 && (
            <div className="space-y-4">
              {/* TLS & Security */}
              {(formData.domainId || formData.createNewDomain) && (
                <div className="p-4 bg-gray-900/50 rounded-lg border border-gray-700 space-y-4">
                  <h3 className="text-white font-medium">Securite</h3>

                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.tlsEnabled}
                      onChange={(e) => setFormData({ ...formData, tlsEnabled: e.target.checked })}
                      className="rounded bg-gray-700 border-gray-600 text-green-500 focus:ring-green-500"
                    />
                    <div>
                      <span className="text-white">Activer TLS (HTTPS)</span>
                      <p className="text-xs text-gray-500">Certificat Let's Encrypt automatique</p>
                    </div>
                  </label>

                  {formData.routeType === 'HTTP' && (
                    <>
                      <label className="flex items-center gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formData.wafEnabled}
                          onChange={(e) => setFormData({ ...formData, wafEnabled: e.target.checked })}
                          className="rounded bg-gray-700 border-gray-600 text-amber-500 focus:ring-amber-500"
                        />
                        <div>
                          <span className="text-white">Activer WAF (ModSecurity)</span>
                          <p className="text-xs text-gray-500">Protection contre les attaques web</p>
                        </div>
                      </label>

                      {formData.wafEnabled && (
                        <div className="grid grid-cols-2 gap-3 pl-8">
                          <div>
                            <label className="block text-xs text-gray-500 mb-1">Mode</label>
                            <select
                              value={formData.wafMode}
                              onChange={(e) => setFormData({ ...formData, wafMode: e.target.value })}
                              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-sm text-white"
                            >
                              <option value="BLOCK">Block</option>
                              <option value="DETECT">Detect Only</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs text-gray-500 mb-1">Niveau</label>
                            <select
                              value={formData.wafLevel}
                              onChange={(e) => setFormData({ ...formData, wafLevel: e.target.value })}
                              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-sm text-white"
                            >
                              <option value="LOW">Low</option>
                              <option value="MEDIUM">Medium</option>
                              <option value="HIGH">High</option>
                              <option value="PARANOID">Paranoid</option>
                            </select>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Route Options */}
              {(formData.domainId || formData.createNewDomain) && formData.routeType === 'HTTP' && (
                <div className="p-4 bg-gray-900/50 rounded-lg border border-gray-700 space-y-3">
                  <h3 className="text-white font-medium">Options de route</h3>

                  <div className="flex flex-wrap gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.websocket}
                        onChange={(e) => setFormData({ ...formData, websocket: e.target.checked })}
                        className="rounded bg-gray-700 border-gray-600 text-primary-500"
                      />
                      <span className="text-sm text-gray-300">WebSocket</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.stripPrefix}
                        onChange={(e) => setFormData({ ...formData, stripPrefix: e.target.checked })}
                        className="rounded bg-gray-700 border-gray-600 text-primary-500"
                      />
                      <span className="text-sm text-gray-300">Strip Prefix</span>
                    </label>
                  </div>
                </div>
              )}

              {/* Service Metadata */}
              <div className="p-4 bg-gray-900/50 rounded-lg border border-gray-700 space-y-4">
                <h3 className="text-white font-medium">Metadata</h3>

                <div>
                  <label className="block text-sm text-gray-400 mb-1">Environnement</label>
                  <select
                    value={formData.environment}
                    onChange={(e) => setFormData({ ...formData, environment: e.target.value })}
                    className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white"
                  >
                    <option value="">Non specifie</option>
                    <option value="production">Production</option>
                    <option value="staging">Staging</option>
                    <option value="development">Development</option>
                    <option value="testing">Testing</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm text-gray-400 mb-1">Tags (separes par virgule)</label>
                  <input
                    type="text"
                    value={formData.tags}
                    onChange={(e) => setFormData({ ...formData, tags: e.target.value })}
                    placeholder="api, backend, nodejs"
                    className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white"
                  />
                </div>

                <div>
                  <label className="block text-sm text-gray-400 mb-1">Health Endpoint</label>
                  <input
                    type="text"
                    value={formData.healthEndpoint}
                    onChange={(e) => setFormData({ ...formData, healthEndpoint: e.target.value })}
                    placeholder="/health ou /api/status"
                    className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white"
                  />
                </div>
              </div>

              {/* Final Preview */}
              <div className="p-4 bg-primary-900/30 rounded-lg border border-primary-500/30">
                <h3 className="text-primary-400 font-medium mb-3">Resume</h3>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Service:</span>
                    <span className="text-white">{formData.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Backend:</span>
                    <span className="text-white font-mono text-xs">{getServiceUrl()}</span>
                  </div>
                  {(formData.domainId || formData.createNewDomain) && (
                    <>
                      <div className="flex justify-between">
                        <span className="text-gray-400">URL publique:</span>
                        <span className="text-cyan-400 font-mono text-xs">{getPreviewUrl()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-400">TLS:</span>
                        <span className={formData.tlsEnabled ? 'text-green-400' : 'text-gray-500'}>
                          {formData.tlsEnabled ? 'Actif' : 'Inactif'}
                        </span>
                      </div>
                      {formData.wafEnabled && (
                        <div className="flex justify-between">
                          <span className="text-gray-400">WAF:</span>
                          <span className="text-amber-400">{formData.wafMode} / {formData.wafLevel}</span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer with navigation */}
        <div className="p-6 border-t border-gray-700 flex justify-between">
          <button
            onClick={currentStep === 1 ? onClose : goToPrevStep}
            className="flex items-center px-4 py-2 text-gray-400 hover:text-white transition-colors"
          >
            <ChevronLeftIcon className="h-5 w-5 mr-1" />
            {currentStep === 1 ? 'Annuler' : 'Precedent'}
          </button>

          {currentStep < 3 ? (
            <button
              onClick={goToNextStep}
              className="flex items-center px-6 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white"
            >
              Suivant
              <ChevronRightIcon className="h-5 w-5 ml-1" />
            </button>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={isSubmitting}
              className="flex items-center px-6 py-2 bg-green-600 rounded-lg hover:bg-green-700 transition-colors text-white disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <ArrowPathIcon className="h-5 w-5 mr-2 animate-spin" />
                  Creation...
                </>
              ) : (
                <>
                  <CheckIcon className="h-5 w-5 mr-2" />
                  {editingService ? 'Mettre a jour' : 'Creer le service'}
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
