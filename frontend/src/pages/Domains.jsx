import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { domainApi, traefikApi, ovhApi, dynhostApi, certificateApi, routeApi } from '../services/api';
import {
  PlusIcon,
  TrashIcon,
  CogIcon,
  ArrowPathIcon,
  GlobeAltIcon,
  LinkIcon,
  ShieldCheckIcon,
  SignalIcon,
  ArrowDownTrayIcon,
  PencilIcon,
  ShieldExclamationIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';

const DYNHOST_PROVIDERS = [
  { value: 'OVH', label: 'OVH DynHost (Europe)' },
  { value: 'OVH_API', label: 'OVH API (Canada/Europe)' },
  { value: 'NOIP', label: 'No-IP' },
  { value: 'DYNDNS', label: 'DynDNS' },
  { value: 'CLOUDFLARE', label: 'Cloudflare' },
];

const CERTIFICATE_TYPES = [
  { value: 'LETSENCRYPT', label: "Let's Encrypt", description: 'Certificat automatique (domaines publics)' },
  { value: 'MKCERT', label: 'mkcert (Local)', description: 'Certificat local pour dev (.local, .test)' },
  { value: 'MANUAL', label: 'Manuel', description: 'Certificat fourni manuellement' },
  { value: 'NONE', label: 'Aucun', description: 'Pas de certificat TLS' },
];

export default function Domains() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editingDomain, setEditingDomain] = useState(null);
  const [activeTab, setActiveTab] = useState('general');
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    provider: 'MANUAL',
    traefikId: '',
    autoSync: false,
    certificateType: 'LETSENCRYPT',
    ovhCredentialId: '',
    wildcardSans: [],
    wwwRedirect: 'NONE',
  });
  const [dynhostForm, setDynhostForm] = useState({
    enabled: false,
    provider: 'OVH',
    hostname: '',
    username: '',
    password: '',
    checkInterval: 300,
  });
  const [dynhostConfig, setDynhostConfig] = useState(null);
  const [certInfo, setCertInfo] = useState(null);
  const [domainRoutes, setDomainRoutes] = useState([]);
  const [wildcardAnalysis, setWildcardAnalysis] = useState(null);
  const [isAnalyzingWildcards, setIsAnalyzingWildcards] = useState(false);
  const [editingRoute, setEditingRoute] = useState(null);
  const [routeForm, setRouteForm] = useState({
    subdomain: '',
    pathPrefix: '',
    type: 'HTTP',
    serviceUrl: '',
    enabled: true,
    tlsEnabled: true,
    websocket: false,
    stripPrefix: false,
    wafEnabled: false,
    wafMode: 'BLOCK',
    wafLevel: 'MEDIUM',
  });

  const { data: domains, isLoading } = useQuery({
    queryKey: ['domains'],
    queryFn: () => domainApi.getDomains().then((res) => res.data),
  });

  const { data: instances } = useQuery({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res) => res.data),
  });

  const { data: ovhCredentials } = useQuery({
    queryKey: ['ovh-credentials'],
    queryFn: () => ovhApi.getCredentials().then((res) => res.data),
  });

  const { data: publicIp } = useQuery({
    queryKey: ['public-ip'],
    queryFn: () => dynhostApi.getPublicIp().then((res) => res.data.ip),
    refetchInterval: 60000,
  });

  // Load DynHost config and routes when editing
  useEffect(() => {
    if (editingDomain?.id) {
      dynhostApi.getConfig(editingDomain.id)
        .then(res => {
          setDynhostConfig(res.data);
          if (res.data && !res.data.error) {
            setDynhostForm({
              enabled: res.data.enabled,
              provider: res.data.provider || 'OVH',
              hostname: res.data.hostname || '',
              username: '',
              password: '',
              checkInterval: res.data.checkInterval || 300,
            });
          } else {
            // Reset form if config has error
            setDynhostForm({
              enabled: false,
              provider: 'OVH',
              hostname: '',
              username: '',
              password: '',
              checkInterval: 300,
            });
          }
        })
        .catch(() => {
          setDynhostConfig(null);
          // Reset form when no config exists
          setDynhostForm({
            enabled: false,
            provider: 'OVH',
            hostname: '',
            username: '',
            password: '',
            checkInterval: 300,
          });
        });

      certificateApi.getCertificate(editingDomain.id)
        .then(res => setCertInfo(res.data))
        .catch(() => setCertInfo(null));

      // Load routes for this domain
      routeApi.getRoutes({ domainId: editingDomain.id })
        .then(res => setDomainRoutes(res.data))
        .catch(() => setDomainRoutes([]));

      // Analyze wildcards if Let's Encrypt
      if (editingDomain.certificateType === 'LETSENCRYPT') {
        setIsAnalyzingWildcards(true);
        domainApi.analyzeWildcards(editingDomain.id)
          .then(res => setWildcardAnalysis(res.data))
          .catch(() => setWildcardAnalysis(null))
          .finally(() => setIsAnalyzingWildcards(false));
      }
    } else {
      setDomainRoutes([]);
      setWildcardAnalysis(null);
    }
  }, [editingDomain?.id]);

  // Route update mutation
  const updateRouteMutation = useMutation({
    mutationFn: ({ routeId, data }) => routeApi.updateRoute(routeId, data),
    onSuccess: () => {
      toast.success('Route updated');
      setEditingRoute(null);
      // Refresh routes
      if (editingDomain?.id) {
        routeApi.getRoutes({ domainId: editingDomain.id })
          .then(res => setDomainRoutes(res.data))
          .catch(() => {});
      }
      queryClient.invalidateQueries(['domains']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to update route');
    },
  });

  const handleEditRoute = (route) => {
    setRouteForm({
      subdomain: route.subdomain || '@',
      pathPrefix: route.pathPrefix || '',
      type: route.type || 'HTTP',
      serviceUrl: route.serviceUrl || '',
      enabled: route.enabled !== false,
      tlsEnabled: route.tlsEnabled !== false,
      websocket: route.websocket || false,
      stripPrefix: route.stripPrefix || false,
      wafEnabled: route.wafEnabled || false,
      wafMode: route.wafMode || 'BLOCK',
      wafLevel: route.wafLevel || 'MEDIUM',
    });
    setEditingRoute(route);
  };

  const handleSaveRoute = () => {
    if (!editingRoute) return;
    updateRouteMutation.mutate({
      routeId: editingRoute.id,
      data: routeForm,
    });
  };

  const createMutation = useMutation({
    mutationFn: (data) => domainApi.createDomain(data),
    onSuccess: () => {
      toast.success('Domain created');
      queryClient.invalidateQueries(['domains']);
      setShowModal(false);
      resetForm();
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to create');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => domainApi.updateDomain(id, data),
    onSuccess: () => {
      toast.success('Domain updated');
      queryClient.invalidateQueries(['domains']);
      setShowModal(false);
      resetForm();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => domainApi.deleteDomain(id),
    onSuccess: () => {
      toast.success('Domain deleted');
      queryClient.invalidateQueries(['domains']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to delete');
    },
  });

  const syncMutation = useMutation({
    mutationFn: (id) => ovhApi.syncDomain(id),
    onSuccess: () => {
      toast.success('Sync completed');
      queryClient.invalidateQueries(['domains']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Sync failed');
    },
  });

  const saveDynhostMutation = useMutation({
    mutationFn: ({ domainId, data }) => dynhostApi.saveConfig(domainId, data),
    onSuccess: () => {
      toast.success('DynHost configuration saved');
      queryClient.invalidateQueries(['domains']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to save DynHost config');
    },
  });

  const deleteDynhostMutation = useMutation({
    mutationFn: (domainId) => dynhostApi.deleteConfig(domainId),
    onSuccess: () => {
      toast.success('DynHost configuration deleted');
      setDynhostConfig(null);
      setDynhostForm({
        enabled: false,
        provider: 'OVH',
        hostname: '',
        username: '',
        password: '',
        checkInterval: 300,
      });
    },
  });

  const testDynhostMutation = useMutation({
    mutationFn: (domainId) => dynhostApi.testUpdate(domainId),
    onSuccess: (res) => {
      if (res.data.success) {
        toast.success(`DynHost updated: ${res.data.message}`);
      } else {
        toast.error(res.data.error || 'Update failed');
      }
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Test failed');
    },
  });

  const generateCertMutation = useMutation({
    mutationFn: (domainId) => certificateApi.generateCertificate(domainId),
    onSuccess: () => {
      toast.success('Certificate generated');
      queryClient.invalidateQueries(['domains']);
      if (editingDomain) {
        certificateApi.getCertificate(editingDomain.id)
          .then(res => setCertInfo(res.data))
          .catch(() => {});
      }
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to generate certificate');
    },
  });

  const deleteCertMutation = useMutation({
    mutationFn: (domainId) => certificateApi.deleteCertificate(domainId),
    onSuccess: () => {
      toast.success('Certificate deleted');
      setCertInfo(null);
    },
  });

  const syncWildcardsMutation = useMutation({
    mutationFn: (domainId) => domainApi.syncWildcards(domainId),
    onSuccess: (res) => {
      const data = res.data;
      if (data.added?.length > 0) {
        toast.success(`Wildcards ajoutés: ${data.added.join(', ')}`);
        // Update form data with new wildcards
        setFormData(prev => ({
          ...prev,
          wildcardSans: data.currentWildcards || prev.wildcardSans
        }));
        // Refresh analysis
        if (editingDomain?.id) {
          domainApi.analyzeWildcards(editingDomain.id)
            .then(res => setWildcardAnalysis(res.data))
            .catch(() => {});
        }
        queryClient.invalidateQueries(['domains']);
      } else {
        toast.success('Wildcards déjà à jour');
      }
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Échec de la synchronisation');
    },
  });

  const resetForm = () => {
    setFormData({
      name: '',
      description: '',
      provider: 'MANUAL',
      traefikId: '',
      autoSync: false,
      certificateType: 'LETSENCRYPT',
      ovhCredentialId: '',
      wildcardSans: [],
      wwwRedirect: 'NONE',
    });
    setDynhostForm({
      enabled: false,
      provider: 'OVH',
      hostname: '',
      username: '',
      password: '',
      checkInterval: 300,
    });
    setDynhostConfig(null);
    setCertInfo(null);
    setEditingDomain(null);
    setActiveTab('general');
    setWildcardAnalysis(null);
  };

  const handleEdit = (domain) => {
    setEditingDomain(domain);
    setFormData({
      name: domain.name,
      description: domain.description || '',
      provider: domain.provider,
      traefikId: domain.traefikId || '',
      autoSync: domain.autoSync,
      certificateType: domain.certificateType || 'LETSENCRYPT',
      ovhCredentialId: domain.ovhCredentialId || '',
      wildcardSans: domain.wildcardSans || [],
      wwwRedirect: domain.wwwRedirect || 'NONE',
    });
    setShowModal(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const data = {
      ...formData,
      traefikId: formData.traefikId || null,
      ovhCredentialId: formData.ovhCredentialId || null,
    };

    if (editingDomain) {
      updateMutation.mutate({ id: editingDomain.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  const handleSaveDynhost = () => {
    if (!editingDomain) return;

    // For new config, credentials are required (except for OVH_API which uses domain's OVH credentials)
    const isNewConfig = !dynhostConfig?.hasCredentials;
    const isOvhApi = dynhostForm.provider === 'OVH_API';
    if (isNewConfig && !isOvhApi && (!dynhostForm.username || !dynhostForm.password)) {
      toast.error('Username and password are required for new DynHost configuration');
      return;
    }

    // For OVH_API, check that the domain has OVH credentials linked
    if (isOvhApi && !editingDomain?.ovhCredentialId) {
      toast.error('Please link OVH credentials to this domain first (General tab)');
      return;
    }

    const provider = dynhostForm.provider || 'OVH';
    const data = {
      provider,
      hostname: dynhostForm.hostname || editingDomain.name,
      enabled: dynhostForm.enabled,
      checkInterval: parseInt(dynhostForm.checkInterval) || 300,
    };

    if (dynhostForm.username && dynhostForm.password) {
      data.username = dynhostForm.username;
      data.password = dynhostForm.password;
    }

    saveDynhostMutation.mutate({ domainId: editingDomain.id, data });
  };

  const downloadCaRoot = async () => {
    try {
      const response = await certificateApi.downloadCaRoot();
      const blob = new Blob([response.data], { type: 'application/x-pem-file' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'traefik-manager-ca.pem';
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('CA root downloaded');
    } catch (error) {
      toast.error('Failed to download CA root');
    }
  };

  const statusColors = {
    ACTIVE: 'bg-green-500/20 text-green-300',
    INACTIVE: 'bg-gray-500/20 text-gray-300',
    ERROR: 'bg-red-500/20 text-red-300',
    PENDING_SYNC: 'bg-yellow-500/20 text-yellow-300',
  };

  const providerLabels = {
    OVH: { label: 'OVH', color: 'bg-blue-500/20 text-blue-300' },
    CLOUDFLARE: { label: 'Cloudflare', color: 'bg-orange-500/20 text-orange-300' },
    MANUAL: { label: 'Manual', color: 'bg-gray-500/20 text-gray-300' },
    LOCAL: { label: 'Local', color: 'bg-purple-500/20 text-purple-300' },
  };

  const certTypeLabels = {
    LETSENCRYPT: { label: "Let's Encrypt", color: 'bg-green-500/20 text-green-300' },
    MKCERT: { label: 'mkcert', color: 'bg-purple-500/20 text-purple-300' },
    MANUAL: { label: 'Manual', color: 'bg-gray-500/20 text-gray-300' },
    NONE: { label: 'None', color: 'bg-red-500/20 text-red-300' },
  };

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white">Domains</h1>
          <p className="text-gray-400 mt-1">Manage your domains, DynHost and certificates</p>
          {publicIp && (
            <p className="text-sm text-gray-500 mt-1">
              Public IP: <span className="text-primary-400 font-mono">{publicIp}</span>
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <button
            onClick={downloadCaRoot}
            className="flex items-center px-4 py-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors text-white"
            title="Download CA root certificate for local SSL"
          >
            <ArrowDownTrayIcon className="h-5 w-5 mr-2" />
            CA Root
          </button>
          <button
            onClick={() => {
              resetForm();
              setShowModal(true);
            }}
            className="flex items-center px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white"
          >
            <PlusIcon className="h-5 w-5 mr-2" />
            Add Domain
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500"></div>
        </div>
      ) : domains?.length > 0 ? (
        <div className="grid gap-4">
          {domains.map((domain) => (
            <div
              key={domain.id}
              className="bg-gray-800 rounded-xl p-6 border border-gray-700"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-start">
                  <div className="p-3 bg-green-500/20 rounded-lg mr-4">
                    <GlobeAltIcon className="h-6 w-6 text-green-400" />
                  </div>
                  <div>
                    <div className="flex items-center gap-3 flex-wrap">
                      <h3 className="text-lg font-semibold text-white">
                        {domain.name}
                      </h3>
                      <span
                        className={`text-xs px-2 py-1 rounded ${
                          providerLabels[domain.provider]?.color
                        }`}
                      >
                        {providerLabels[domain.provider]?.label}
                      </span>
                      <span
                        className={`text-xs px-2 py-1 rounded ${
                          statusColors[domain.status]
                        }`}
                      >
                        {domain.status}
                      </span>
                      {domain.certificateType && (
                        <span
                          className={`text-xs px-2 py-1 rounded flex items-center gap-1 ${
                            certTypeLabels[domain.certificateType]?.color
                          }`}
                        >
                          <ShieldCheckIcon className="h-3 w-3" />
                          {certTypeLabels[domain.certificateType]?.label}
                        </span>
                      )}
                      {domain.dynHost?.enabled && (
                        <span className="text-xs px-2 py-1 rounded bg-cyan-500/20 text-cyan-300 flex items-center gap-1">
                          <SignalIcon className="h-3 w-3" />
                          DynHost
                        </span>
                      )}
                    </div>
                    {domain.description && (
                      <p className="text-gray-400 text-sm mt-1">
                        {domain.description}
                      </p>
                    )}
                    <div className="flex gap-4 mt-2 text-sm text-gray-400 flex-wrap">
                      {domain.traefik && (
                        <span className="flex items-center">
                          <LinkIcon className="h-4 w-4 mr-1" />
                          {domain.traefik.name}
                        </span>
                      )}
                      <span>{domain._count?.routes || 0} routes</span>
                      <span>{domain._count?.records || 0} DNS records</span>
                      {domain.dynHost?.lastIp && (
                        <span className="text-cyan-400">
                          Last IP: {domain.dynHost.lastIp}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {domain.provider === 'OVH' && domain.ovhCredentialId && (
                    <button
                      onClick={() => syncMutation.mutate(domain.id)}
                      className="p-2 text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors"
                      title="Sync with OVH"
                    >
                      <ArrowPathIcon className="h-5 w-5" />
                    </button>
                  )}
                  <button
                    onClick={() => handleEdit(domain)}
                    className="p-2 text-gray-400 hover:bg-gray-700 rounded-lg transition-colors"
                    title="Edit"
                  >
                    <CogIcon className="h-5 w-5" />
                  </button>
                  <button
                    onClick={() => {
                      if (confirm('Delete this domain?')) {
                        deleteMutation.mutate(domain.id);
                      }
                    }}
                    className="p-2 text-red-400 hover:bg-red-500/20 rounded-lg transition-colors"
                    title="Delete"
                  >
                    <TrashIcon className="h-5 w-5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-12 bg-gray-800 rounded-xl border border-gray-700">
          <GlobeAltIcon className="h-12 w-12 text-gray-500 mx-auto mb-4" />
          <p className="text-gray-400">No domains yet</p>
          <button
            onClick={() => setShowModal(true)}
            className="mt-4 text-primary-400 hover:text-primary-300"
          >
            Add your first domain
          </button>
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-xl w-full max-w-2xl border border-gray-700 max-h-[90vh] overflow-hidden flex flex-col">
            <div className="p-6 border-b border-gray-700">
              <h2 className="text-xl font-semibold text-white">
                {editingDomain ? 'Edit Domain' : 'New Domain'}
              </h2>
              {editingDomain && (
                <div className="flex gap-2 mt-4">
                  {['general', 'routes', 'dynhost', 'certificate'].map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab(tab)}
                      className={`px-4 py-2 rounded-lg text-sm transition-colors ${
                        activeTab === tab
                          ? 'bg-primary-600 text-white'
                          : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                      }`}
                    >
                      {tab === 'general' && 'General'}
                      {tab === 'routes' && 'Routes'}
                      {tab === 'dynhost' && 'DynHost'}
                      {tab === 'certificate' && 'Certificate'}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              {/* General Tab */}
              {activeTab === 'general' && (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">
                      Domain Name
                    </label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) =>
                        setFormData({ ...formData, name: e.target.value })
                      }
                      placeholder="example.com"
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                      required
                      disabled={editingDomain}
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">
                      Description
                    </label>
                    <input
                      type="text"
                      value={formData.description}
                      onChange={(e) =>
                        setFormData({ ...formData, description: e.target.value })
                      }
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm text-gray-400 mb-1">Provider</label>
                      <select
                        value={formData.provider}
                        onChange={(e) =>
                          setFormData({ ...formData, provider: e.target.value })
                        }
                        className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                      >
                        <option value="MANUAL">Manual</option>
                        <option value="OVH">OVH</option>
                        <option value="CLOUDFLARE">Cloudflare</option>
                        <option value="LOCAL">Local</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm text-gray-400 mb-1">
                        Certificate Type
                      </label>
                      <select
                        value={formData.certificateType}
                        onChange={(e) =>
                          setFormData({ ...formData, certificateType: e.target.value })
                        }
                        className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                      >
                        {CERTIFICATE_TYPES.map((type) => (
                          <option key={type.value} value={type.value}>
                            {type.label}
                          </option>
                        ))}
                      </select>
                      <p className="text-xs text-gray-500 mt-1">
                        {CERTIFICATE_TYPES.find(t => t.value === formData.certificateType)?.description}
                      </p>
                    </div>
                  </div>

                  {/* Wildcard SANs for multi-level subdomains - only for Let's Encrypt */}
                  {formData.certificateType === 'LETSENCRYPT' && (
                    <div>
                      <label className="block text-sm text-gray-400 mb-1">
                        Wildcard SANs (sous-domaines multi-niveaux)
                      </label>

                      {/* Auto-detection panel - only when editing existing domain */}
                      {editingDomain && (
                        <div className="mb-3 p-3 bg-gray-700/50 rounded-lg border border-gray-600">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-sm text-gray-300 font-medium">Détection automatique</span>
                            {isAnalyzingWildcards ? (
                              <span className="text-xs text-gray-500">Analyse en cours...</span>
                            ) : wildcardAnalysis?.missingWildcards?.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => syncWildcardsMutation.mutate(editingDomain.id)}
                                disabled={syncWildcardsMutation.isPending}
                                className="px-3 py-1 text-xs bg-green-600 hover:bg-green-500 text-white rounded-lg transition-colors disabled:opacity-50"
                              >
                                {syncWildcardsMutation.isPending ? 'Sync...' : 'Synchroniser'}
                              </button>
                            ) : (
                              <span className="text-xs text-green-400">OK</span>
                            )}
                          </div>

                          {isAnalyzingWildcards ? (
                            <div className="flex items-center gap-2 text-gray-400 text-sm">
                              <div className="animate-spin h-4 w-4 border-2 border-primary-500 border-t-transparent rounded-full"></div>
                              Analyse des routes...
                            </div>
                          ) : wildcardAnalysis ? (
                            <div className="space-y-2">
                              {wildcardAnalysis.missingWildcards?.length > 0 ? (
                                <div className="text-sm">
                                  <span className="text-yellow-400">Wildcards manquants :</span>
                                  <ul className="mt-1 space-y-1">
                                    {wildcardAnalysis.missingWildcards.map((wc, i) => (
                                      <li key={i} className="flex items-center gap-2 text-xs">
                                        <span className="text-yellow-300 font-mono">{wc.wildcard}</span>
                                        <span className="text-gray-500">←</span>
                                        <span className="text-gray-400">
                                          {wc.subdomains.slice(0, 3).join(', ')}
                                          {wc.subdomains.length > 3 && ` +${wc.subdomains.length - 3}`}
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              ) : wildcardAnalysis.routesAnalyzed > 0 ? (
                                <p className="text-xs text-green-400">
                                  Tous les wildcards nécessaires sont configurés ({wildcardAnalysis.routesAnalyzed} routes analysées)
                                </p>
                              ) : (
                                <p className="text-xs text-gray-500">
                                  Aucune route avec sous-sous-domaine détectée
                                </p>
                              )}
                            </div>
                          ) : (
                            <p className="text-xs text-gray-500">
                              Ajoutez des routes avec sous-sous-domaines pour activer la détection
                            </p>
                          )}
                        </div>
                      )}

                      {/* Manual wildcard list */}
                      <div className="space-y-2">
                        {(formData.wildcardSans || []).map((san, index) => (
                          <div key={index} className="flex gap-2">
                            <input
                              type="text"
                              value={san}
                              onChange={(e) => {
                                const newSans = [...formData.wildcardSans];
                                newSans[index] = e.target.value;
                                setFormData({ ...formData, wildcardSans: newSans });
                              }}
                              placeholder="*.api.example.com"
                              className="flex-1 px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const newSans = formData.wildcardSans.filter((_, i) => i !== index);
                                setFormData({ ...formData, wildcardSans: newSans });
                              }}
                              className="px-3 py-2 bg-red-600/20 text-red-400 rounded-lg hover:bg-red-600/30"
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            setFormData({
                              ...formData,
                              wildcardSans: [...(formData.wildcardSans || []), `*.api.${formData.name || 'example.com'}`]
                            });
                          }}
                          className="w-full px-4 py-2 bg-gray-700 border border-dashed border-gray-500 rounded-lg text-gray-400 hover:border-primary-500 hover:text-primary-400"
                        >
                          + Ajouter un wildcard SAN manuellement
                        </button>
                      </div>
                      <p className="text-xs text-gray-500 mt-1">
                        Pour les sous-sous-domaines (ex: dev.api.example.com), ajoutez *.api.example.com
                      </p>
                    </div>
                  )}

                  {ovhCredentials?.length > 0 && (
                    <div>
                      <label className="block text-sm text-gray-400 mb-1">
                        OVH Credential
                        <span className="text-gray-500 text-xs ml-2">
                          (for DNS sync, DynHost API, etc.)
                        </span>
                      </label>
                      <select
                        value={formData.ovhCredentialId}
                        onChange={(e) =>
                          setFormData({ ...formData, ovhCredentialId: e.target.value })
                        }
                        className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                      >
                        <option value="">Select credential</option>
                        {ovhCredentials.map((cred) => (
                          <option key={cred.id} value={cred.id}>
                            {cred.name}
                          </option>
                        ))}
                      </select>
                      <p className="text-xs text-gray-500 mt-1">
                        Required for OVH API DynHost and DNS synchronization
                      </p>
                    </div>
                  )}
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">
                      Traefik Instance
                    </label>
                    <select
                      value={formData.traefikId}
                      onChange={(e) =>
                        setFormData({ ...formData, traefikId: e.target.value })
                      }
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    >
                      <option value="">Not assigned</option>
                      {instances?.map((instance) => (
                        <option key={instance.id} value={instance.id}>
                          {instance.name} ({instance.role})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">
                      WWW Redirect
                    </label>
                    <select
                      value={formData.wwwRedirect}
                      onChange={(e) =>
                        setFormData({ ...formData, wwwRedirect: e.target.value })
                      }
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    >
                      <option value="NONE">None</option>
                      <option value="APEX_TO_WWW">
                        {formData.name || 'domain.com'} → www.{formData.name || 'domain.com'}
                      </option>
                      <option value="WWW_TO_APEX">
                        www.{formData.name || 'domain.com'} → {formData.name || 'domain.com'}
                      </option>
                    </select>
                    <p className="text-xs text-gray-500 mt-1">
                      Permanent 301 redirect between apex domain and www subdomain
                    </p>
                  </div>
                  <div className="flex items-center">
                    <label className="flex items-center">
                      <input
                        type="checkbox"
                        checked={formData.autoSync}
                        onChange={(e) =>
                          setFormData({ ...formData, autoSync: e.target.checked })
                        }
                        className="mr-2"
                      />
                      <span className="text-sm text-gray-400">Auto-sync DNS</span>
                    </label>
                  </div>
                  <div className="flex justify-end gap-3 mt-6">
                    <button
                      type="button"
                      onClick={() => {
                        setShowModal(false);
                        resetForm();
                      }}
                      className="px-4 py-2 text-gray-400 hover:text-white transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white"
                    >
                      {editingDomain ? 'Update' : 'Create'}
                    </button>
                  </div>
                </form>
              )}

              {/* Routes Tab */}
              {activeTab === 'routes' && editingDomain && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-gray-400">
                      {domainRoutes.length} route{domainRoutes.length !== 1 ? 's' : ''} configured
                    </p>
                  </div>

                  {domainRoutes.length === 0 ? (
                    <div className="text-center py-8 text-gray-500">
                      No routes configured for this domain
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {domainRoutes.map((route) => {
                        const fullDomain = route.subdomain === '@'
                          ? editingDomain.name
                          : `${route.subdomain}.${editingDomain.name}`;
                        return (
                          <div
                            key={route.id}
                            className="flex items-center justify-between p-3 bg-gray-700/50 rounded-lg group"
                          >
                            <div className="flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-sm text-cyan-400 font-mono">{fullDomain}</span>
                                {route.pathPrefix && (
                                  <span className="text-xs text-gray-500">{route.pathPrefix}</span>
                                )}
                                {route.type !== 'HTTP' && (
                                  <span className={`text-xs px-1.5 py-0.5 rounded ${
                                    route.type === 'TCP' ? 'bg-cyan-500/20 text-cyan-300' : 'bg-amber-500/20 text-amber-300'
                                  }`}>
                                    {route.type}
                                  </span>
                                )}
                                {!route.enabled && (
                                  <span className="text-xs px-1.5 py-0.5 rounded bg-red-500/20 text-red-300">disabled</span>
                                )}
                                {route.wafEnabled && (
                                  <span className="text-xs px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 flex items-center gap-1">
                                    <ShieldExclamationIcon className="h-3 w-3" />
                                    WAF
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-gray-500 mt-1">
                                → {route.serviceUrl}
                              </div>
                            </div>
                            <button
                              onClick={() => handleEditRoute(route)}
                              className="p-2 text-gray-400 hover:text-white hover:bg-gray-600 rounded-lg transition-colors"
                              title="Edit route"
                            >
                              <PencilIcon className="h-4 w-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Route Edit Modal */}
                  {editingRoute && (
                    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60]">
                      <div className="bg-gray-800 rounded-xl p-6 w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
                        <div className="flex items-center justify-between mb-6">
                          <h3 className="text-lg font-semibold text-white">Edit Route</h3>
                          <button
                            onClick={() => setEditingRoute(null)}
                            className="p-1 text-gray-400 hover:text-white"
                          >
                            <XMarkIcon className="h-5 w-5" />
                          </button>
                        </div>

                        <div className="space-y-4">
                          {/* Subdomain */}
                          <div>
                            <label className="block text-sm font-medium text-gray-400 mb-1">Subdomain</label>
                            <input
                              type="text"
                              value={routeForm.subdomain}
                              onChange={(e) => setRouteForm({ ...routeForm, subdomain: e.target.value })}
                              placeholder="@ for root, or subdomain name"
                              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-primary-500"
                            />
                          </div>

                          {/* Path Prefix */}
                          <div>
                            <label className="block text-sm font-medium text-gray-400 mb-1">Path Prefix</label>
                            <input
                              type="text"
                              value={routeForm.pathPrefix}
                              onChange={(e) => setRouteForm({ ...routeForm, pathPrefix: e.target.value })}
                              placeholder="/api, /v1, etc."
                              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-primary-500"
                            />
                          </div>

                          {/* Service URL */}
                          <div>
                            <label className="block text-sm font-medium text-gray-400 mb-1">Service URL</label>
                            <input
                              type="text"
                              value={routeForm.serviceUrl}
                              onChange={(e) => setRouteForm({ ...routeForm, serviceUrl: e.target.value })}
                              placeholder="http://service:8080"
                              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-primary-500"
                            />
                          </div>

                          {/* Route Type */}
                          <div>
                            <label className="block text-sm font-medium text-gray-400 mb-1">Route Type</label>
                            <select
                              value={routeForm.type}
                              onChange={(e) => setRouteForm({ ...routeForm, type: e.target.value })}
                              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                            >
                              <option value="HTTP">HTTP/HTTPS</option>
                              <option value="TCP">TCP</option>
                              <option value="UDP">UDP</option>
                            </select>
                          </div>

                          {/* Checkboxes */}
                          <div className="grid grid-cols-2 gap-4">
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={routeForm.enabled}
                                onChange={(e) => setRouteForm({ ...routeForm, enabled: e.target.checked })}
                                className="rounded bg-gray-700 border-gray-600 text-primary-500"
                              />
                              <span className="text-sm text-gray-300">Enabled</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={routeForm.tlsEnabled}
                                onChange={(e) => setRouteForm({ ...routeForm, tlsEnabled: e.target.checked })}
                                className="rounded bg-gray-700 border-gray-600 text-primary-500"
                              />
                              <span className="text-sm text-gray-300">TLS</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={routeForm.websocket}
                                onChange={(e) => setRouteForm({ ...routeForm, websocket: e.target.checked })}
                                className="rounded bg-gray-700 border-gray-600 text-primary-500"
                              />
                              <span className="text-sm text-gray-300">WebSocket</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={routeForm.stripPrefix}
                                onChange={(e) => setRouteForm({ ...routeForm, stripPrefix: e.target.checked })}
                                className="rounded bg-gray-700 border-gray-600 text-primary-500"
                              />
                              <span className="text-sm text-gray-300">Strip Prefix</span>
                            </label>
                          </div>

                          {/* WAF Section */}
                          {routeForm.type === 'HTTP' && (
                            <div className="border-t border-gray-700 pt-4 mt-4">
                              <div className="flex items-center justify-between mb-3">
                                <div className="flex items-center gap-2">
                                  <ShieldExclamationIcon className="h-5 w-5 text-amber-500" />
                                  <span className="text-sm font-medium text-gray-300">WAF (Web Application Firewall)</span>
                                </div>
                                <label className="relative inline-flex items-center cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={routeForm.wafEnabled}
                                    onChange={(e) => setRouteForm({ ...routeForm, wafEnabled: e.target.checked })}
                                    className="sr-only peer"
                                  />
                                  <div className="w-9 h-5 bg-gray-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-600"></div>
                                </label>
                              </div>

                              {routeForm.wafEnabled && (
                                <div className="grid grid-cols-2 gap-3 pl-7">
                                  <div>
                                    <label className="block text-xs text-gray-500 mb-1">Mode</label>
                                    <select
                                      value={routeForm.wafMode}
                                      onChange={(e) => setRouteForm({ ...routeForm, wafMode: e.target.value })}
                                      className="w-full px-2 py-1.5 bg-gray-700 border border-gray-600 rounded text-sm text-white focus:outline-none focus:border-amber-500"
                                    >
                                      <option value="BLOCK">Block</option>
                                      <option value="DETECT">Detect Only</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-xs text-gray-500 mb-1">Security Level</label>
                                    <select
                                      value={routeForm.wafLevel}
                                      onChange={(e) => setRouteForm({ ...routeForm, wafLevel: e.target.value })}
                                      className="w-full px-2 py-1.5 bg-gray-700 border border-gray-600 rounded text-sm text-white focus:outline-none focus:border-amber-500"
                                    >
                                      <option value="LOW">Low (PL1)</option>
                                      <option value="MEDIUM">Medium (PL2)</option>
                                      <option value="HIGH">High (PL3)</option>
                                      <option value="PARANOID">Paranoid (PL4)</option>
                                    </select>
                                  </div>
                                  <div className="col-span-2">
                                    <p className="text-xs text-gray-500">
                                      {routeForm.wafMode === 'BLOCK'
                                        ? 'Malicious requests will be blocked.'
                                        : 'Threats will be logged but not blocked.'}
                                    </p>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Actions */}
                        <div className="flex justify-end gap-3 mt-6">
                          <button
                            onClick={() => setEditingRoute(null)}
                            className="px-4 py-2 text-gray-400 hover:text-white transition-colors"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={handleSaveRoute}
                            disabled={updateRouteMutation.isPending}
                            className="px-4 py-2 bg-primary-600 hover:bg-primary-500 text-white rounded-lg transition-colors disabled:opacity-50"
                          >
                            {updateRouteMutation.isPending ? 'Saving...' : 'Save Changes'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* DynHost Tab */}
              {activeTab === 'dynhost' && editingDomain && (
                <div className="space-y-4">
                  <div className="bg-gray-700/50 rounded-lg p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm text-gray-400">Current Public IP</span>
                      <span className="font-mono text-primary-400">{publicIp || 'Loading...'}</span>
                    </div>
                    {dynhostConfig?.lastIp && (
                      <div className="flex items-center justify-between">
                        <span className="text-sm text-gray-400">Last Recorded IP</span>
                        <span className="font-mono text-green-400">{dynhostConfig.lastIp}</span>
                      </div>
                    )}
                    {dynhostConfig?.lastUpdate && (
                      <div className="flex items-center justify-between mt-2">
                        <span className="text-sm text-gray-400">Last Update</span>
                        <span className="text-gray-300">
                          {new Date(dynhostConfig.lastUpdate).toLocaleString()}
                        </span>
                      </div>
                    )}
                    {dynhostConfig?.lastError && (
                      <div className="mt-2 p-2 bg-red-500/20 rounded text-red-300 text-sm">
                        {dynhostConfig.lastError}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center">
                    <label className="flex items-center">
                      <input
                        type="checkbox"
                        checked={dynhostForm.enabled}
                        onChange={(e) =>
                          setDynhostForm({ ...dynhostForm, enabled: e.target.checked })
                        }
                        className="mr-2"
                      />
                      <span className="text-sm text-gray-400">Enable DynHost</span>
                    </label>
                  </div>

                  <div>
                    <label className="block text-sm text-gray-400 mb-1">Provider</label>
                    <select
                      value={dynhostForm.provider}
                      onChange={(e) =>
                        setDynhostForm({ ...dynhostForm, provider: e.target.value })
                      }
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    >
                      {DYNHOST_PROVIDERS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm text-gray-400 mb-1">Hostname</label>
                    <input
                      type="text"
                      value={dynhostForm.hostname}
                      onChange={(e) =>
                        setDynhostForm({ ...dynhostForm, hostname: e.target.value })
                      }
                      placeholder={editingDomain.name}
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      The hostname to update (default: domain name)
                    </p>
                  </div>

                  {dynhostForm.provider === 'OVH_API' ? (
                    editingDomain?.ovhCredentialId ? (
                      <div className="p-4 bg-green-900/30 border border-green-700 rounded-lg">
                        <p className="text-sm text-green-300">
                          <strong>OVH API mode:</strong> Uses the OVH credentials configured for this domain.
                        </p>
                      </div>
                    ) : (
                      <div className="p-4 bg-yellow-900/30 border border-yellow-600 rounded-lg">
                        <p className="text-sm text-yellow-300">
                          <strong>OVH API mode:</strong> No OVH credentials linked to this domain.
                        </p>
                        <p className="text-sm text-yellow-200 mt-2">
                          Please go to the <strong>General</strong> tab and select an OVH Credential first.
                        </p>
                        <button
                          type="button"
                          onClick={() => setActiveTab('general')}
                          className="mt-3 px-3 py-1.5 bg-yellow-600 hover:bg-yellow-500 text-white text-sm rounded-lg transition-colors"
                        >
                          Go to General Tab
                        </button>
                      </div>
                    )
                  ) : (
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm text-gray-400 mb-1">
                          Username {dynhostConfig?.hasCredentials ? (
                            <span className="text-gray-500">(saved - leave empty to keep)</span>
                          ) : (
                            <span className="text-red-400">*</span>
                          )}
                        </label>
                        <input
                          type="text"
                          value={dynhostForm.username}
                          onChange={(e) =>
                            setDynhostForm({ ...dynhostForm, username: e.target.value })
                          }
                          placeholder={dynhostConfig?.hasCredentials ? '••••••••' : 'username (required)'}
                          className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                        />
                      </div>
                      <div>
                        <label className="block text-sm text-gray-400 mb-1">
                          Password {dynhostConfig?.hasCredentials ? (
                            <span className="text-gray-500">(saved - leave empty to keep)</span>
                          ) : (
                            <span className="text-red-400">*</span>
                          )}
                        </label>
                        <input
                          type="password"
                          value={dynhostForm.password}
                          onChange={(e) =>
                            setDynhostForm({ ...dynhostForm, password: e.target.value })
                          }
                          placeholder={dynhostConfig?.hasCredentials ? '••••••••' : 'password (required)'}
                          className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-sm text-gray-400 mb-1">
                      Check Interval (seconds)
                    </label>
                    <input
                      type="number"
                      value={dynhostForm.checkInterval}
                      onChange={(e) =>
                        setDynhostForm({ ...dynhostForm, checkInterval: e.target.value })
                      }
                      min="60"
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Minimum: 60 seconds (to avoid rate limiting)
                    </p>
                  </div>

                  <div className="flex justify-between gap-3 mt-6">
                    <div className="flex gap-2">
                      {dynhostConfig && !dynhostConfig.error && (
                        <>
                          <button
                            type="button"
                            onClick={() => testDynhostMutation.mutate(editingDomain.id)}
                            className="px-4 py-2 bg-cyan-600 rounded-lg hover:bg-cyan-700 transition-colors text-white"
                            disabled={testDynhostMutation.isLoading}
                          >
                            {testDynhostMutation.isLoading ? 'Testing...' : 'Test Update'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm('Delete DynHost configuration?')) {
                                deleteDynhostMutation.mutate(editingDomain.id);
                              }
                            }}
                            className="px-4 py-2 bg-red-600 rounded-lg hover:bg-red-700 transition-colors text-white"
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleSaveDynhost}
                      className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white"
                      disabled={saveDynhostMutation.isLoading}
                    >
                      {saveDynhostMutation.isLoading ? 'Saving...' : 'Save DynHost'}
                    </button>
                  </div>
                </div>
              )}

              {/* Certificate Tab */}
              {activeTab === 'certificate' && editingDomain && (
                <div className="space-y-4">
                  <div className="bg-gray-700/50 rounded-lg p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm text-gray-400">Certificate Type</span>
                      <span className={`px-2 py-1 rounded text-sm ${
                        certTypeLabels[editingDomain.certificateType]?.color
                      }`}>
                        {certTypeLabels[editingDomain.certificateType]?.label}
                      </span>
                    </div>
                    {certInfo?.exists && certInfo.certificate && (
                      <>
                        <div className="flex items-center justify-between mt-2">
                          <span className="text-sm text-gray-400">Generated At</span>
                          <span className="text-gray-300">
                            {new Date(certInfo.certificate.generatedAt).toLocaleString()}
                          </span>
                        </div>
                        <div className="flex items-center justify-between mt-2">
                          <span className="text-sm text-gray-400">Expires At</span>
                          <span className="text-gray-300">
                            {new Date(certInfo.certificate.expiresAt).toLocaleString()}
                          </span>
                        </div>
                        <div className="flex items-center justify-between mt-2">
                          <span className="text-sm text-gray-400">Files Exist</span>
                          <span className={certInfo.filesExist ? 'text-green-400' : 'text-red-400'}>
                            {certInfo.filesExist ? 'Yes' : 'No'}
                          </span>
                        </div>
                      </>
                    )}
                  </div>

                  {editingDomain.certificateType === 'MKCERT' && (
                    <div className="space-y-4">
                      <p className="text-sm text-gray-400">
                        mkcert generates locally-trusted SSL certificates for development.
                        Install the CA root certificate on your devices to trust these certificates.
                      </p>

                      <div className="flex gap-3">
                        {!certInfo?.exists ? (
                          <button
                            type="button"
                            onClick={() => generateCertMutation.mutate(editingDomain.id)}
                            className="px-4 py-2 bg-green-600 rounded-lg hover:bg-green-700 transition-colors text-white"
                            disabled={generateCertMutation.isLoading}
                          >
                            {generateCertMutation.isLoading ? 'Generating...' : 'Generate Certificate'}
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => generateCertMutation.mutate(editingDomain.id)}
                              className="px-4 py-2 bg-yellow-600 rounded-lg hover:bg-yellow-700 transition-colors text-white"
                              disabled={generateCertMutation.isLoading}
                            >
                              {generateCertMutation.isLoading ? 'Regenerating...' : 'Regenerate'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (confirm('Delete this certificate?')) {
                                  deleteCertMutation.mutate(editingDomain.id);
                                }
                              }}
                              className="px-4 py-2 bg-red-600 rounded-lg hover:bg-red-700 transition-colors text-white"
                            >
                              Delete
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={downloadCaRoot}
                          className="px-4 py-2 bg-gray-600 rounded-lg hover:bg-gray-500 transition-colors text-white flex items-center"
                        >
                          <ArrowDownTrayIcon className="h-4 w-4 mr-2" />
                          Download CA Root
                        </button>
                      </div>

                      <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4">
                        <h4 className="text-blue-400 font-medium mb-2">How to trust certificates</h4>
                        <ol className="text-sm text-gray-400 list-decimal list-inside space-y-1">
                          <li>Download the CA root certificate</li>
                          <li>Install it in your OS/browser trust store</li>
                          <li>Generate certificate for this domain</li>
                          <li>Deploy Traefik config to use the certificate</li>
                        </ol>
                      </div>
                    </div>
                  )}

                  {editingDomain.certificateType === 'LETSENCRYPT' && (
                    <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-4">
                      <h4 className="text-green-400 font-medium mb-2">Let's Encrypt</h4>
                      <p className="text-sm text-gray-400">
                        Certificates are automatically obtained and renewed by Traefik.
                        Make sure DNS is properly configured and the domain is accessible from the internet.
                      </p>
                    </div>
                  )}

                  {editingDomain.certificateType === 'NONE' && (
                    <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-4">
                      <h4 className="text-yellow-400 font-medium mb-2">No TLS</h4>
                      <p className="text-sm text-gray-400">
                        This domain will not use TLS/SSL. Traffic will be unencrypted.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-gray-700 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setShowModal(false);
                  resetForm();
                }}
                className="px-4 py-2 text-gray-400 hover:text-white transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
