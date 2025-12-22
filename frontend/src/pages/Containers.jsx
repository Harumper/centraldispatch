import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { traefikApi } from '../services/api';
import LogsModal from '../components/LogsModal';
import {
  PlusIcon,
  PlayIcon,
  StopIcon,
  TrashIcon,
  CogIcon,
  ArrowPathIcon,
  ArrowUpCircleIcon,
  ServerStackIcon,
  BoltIcon,
  DocumentTextIcon,
  CommandLineIcon,
  XMarkIcon,
  PencilIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';

// Helper function for WAF mode colors
const getWafModeColor = (mode) => {
  switch (mode) {
    case 'BLOCK':
      return 'bg-red-500/20 text-red-300';
    case 'DETECT':
      return 'bg-yellow-500/20 text-yellow-300';
    default:
      return 'bg-gray-500/20 text-gray-300';
  }
};

export default function Containers() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editingInstance, setEditingInstance] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    role: 'DISPATCHER',
    parentId: '',
    httpPort: 80,
    httpsPort: 443,
    dashboardPort: '',
    // Docker provider settings
    dockerEnabled: false,
    dockerNetwork: '',
    dockerExposedByDefault: false,
    // WAF Container (NGINX + ModSecurity) - for dispatchers
    wafEnabled: false,
    wafMode: 'BLOCK',
    wafLevel: 'MEDIUM',
  });

  // Container type tabs
  const [activeTab, setActiveTab] = useState('traefik'); // 'traefik' | 'waf'

  // Entry Points state
  const [showEntryPointsModal, setShowEntryPointsModal] = useState(false);
  const [selectedInstance, setSelectedInstance] = useState(null);

  // Logs modal state
  const [showLogsModal, setShowLogsModal] = useState(false);
  const [logsInstance, setLogsInstance] = useState(null);
  const [entryPoints, setEntryPoints] = useState([]);
  const [showEntryPointForm, setShowEntryPointForm] = useState(false);
  const [editingEntryPoint, setEditingEntryPoint] = useState(null);
  const [epFormData, setEpFormData] = useState({
    name: '',
    port: '',
    transport: 'TCP',
    routingMode: 'HTTP',
    tlsEnabled: false,
    certResolver: '',
    proxyProtocol: false,
    forwardedHeaders: true,
    description: '',
  });

  // Config Preview state
  const [showConfigPreview, setShowConfigPreview] = useState(false);
  const [configPreview, setConfigPreview] = useState(null);
  const [configLoading, setConfigLoading] = useState(false);

  const { data: instances, isLoading } = useQuery({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res) => res.data),
  });

  const createMutation = useMutation({
    mutationFn: (data) => traefikApi.createInstance(data),
    onSuccess: () => {
      toast.success('Instance created');
      queryClient.invalidateQueries(['traefik-instances']);
      setShowModal(false);
      resetForm();
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to create');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => traefikApi.updateInstance(id, data),
    onSuccess: () => {
      toast.success('Instance updated');
      queryClient.invalidateQueries(['traefik-instances']);
      setShowModal(false);
      resetForm();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => traefikApi.deleteInstance(id),
    onSuccess: () => {
      toast.success('Instance deleted');
      queryClient.invalidateQueries(['traefik-instances']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to delete');
    },
  });

  const deployMutation = useMutation({
    mutationFn: (id) => traefikApi.deploy(id),
    onSuccess: () => {
      toast.success('Instance deployed');
      queryClient.invalidateQueries(['traefik-instances']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to deploy');
    },
  });

  const startMutation = useMutation({
    mutationFn: (id) => traefikApi.start(id),
    onSuccess: () => {
      toast.success('Instance started');
      queryClient.invalidateQueries(['traefik-instances']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to start instance');
    },
  });

  const stopMutation = useMutation({
    mutationFn: (id) => traefikApi.stop(id),
    onSuccess: () => {
      toast.success('Instance stopped');
      queryClient.invalidateQueries(['traefik-instances']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to stop instance');
    },
  });

  const generateConfigMutation = useMutation({
    mutationFn: (id) => traefikApi.generateConfig(id),
    onSuccess: () => {
      toast.success('Config generated');
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to generate config');
    },
  });

  const updateContainerMutation = useMutation({
    mutationFn: (id) => traefikApi.update(id),
    onSuccess: (data) => {
      toast.success(data.data?.message || 'Instance updated to latest version');
      queryClient.invalidateQueries(['traefik-instances']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to update instance');
    },
  });

  // Entry Points mutations
  const createEntryPointMutation = useMutation({
    mutationFn: ({ instanceId, data }) => traefikApi.createEntryPoint(instanceId, data),
    onSuccess: () => {
      toast.success('Entry point created');
      loadEntryPoints(selectedInstance.id);
      setShowEntryPointForm(false);
      resetEpForm();
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to create entry point');
    },
  });

  const updateEntryPointMutation = useMutation({
    mutationFn: ({ instanceId, epId, data }) => traefikApi.updateEntryPoint(instanceId, epId, data),
    onSuccess: () => {
      toast.success('Entry point updated');
      loadEntryPoints(selectedInstance.id);
      setShowEntryPointForm(false);
      resetEpForm();
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to update entry point');
    },
  });

  const deleteEntryPointMutation = useMutation({
    mutationFn: ({ instanceId, epId }) => traefikApi.deleteEntryPoint(instanceId, epId),
    onSuccess: () => {
      toast.success('Entry point deleted');
      loadEntryPoints(selectedInstance.id);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to delete entry point');
    },
  });

  const createDefaultEpMutation = useMutation({
    mutationFn: (instanceId) => traefikApi.createDefaultEntryPoints(instanceId),
    onSuccess: () => {
      toast.success('Default entry points created');
      loadEntryPoints(selectedInstance.id);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to create default entry points');
    },
  });

  // WAF mutations
  const deployWafMutation = useMutation({
    mutationFn: (id) => traefikApi.deployWaf(id),
    onSuccess: () => {
      toast.success('WAF container deployed');
      queryClient.invalidateQueries(['traefik-instances']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to deploy WAF');
    },
  });

  const undeployWafMutation = useMutation({
    mutationFn: (id) => traefikApi.undeployWaf(id),
    onSuccess: () => {
      toast.success('WAF container removed');
      queryClient.invalidateQueries(['traefik-instances']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to remove WAF');
    },
  });

  const resetForm = () => {
    setFormData({
      name: '',
      description: '',
      role: 'DISPATCHER',
      parentId: '',
      httpPort: 80,
      httpsPort: 443,
      dashboardPort: '',
      dockerEnabled: false,
      dockerNetwork: '',
      dockerExposedByDefault: false,
      wafEnabled: false,
      wafMode: 'BLOCK',
      wafLevel: 'MEDIUM',
    });
    setEditingInstance(null);
  };

  const handleEdit = (instance) => {
    setEditingInstance(instance);
    setFormData({
      name: instance.name,
      description: instance.description || '',
      role: instance.role,
      parentId: instance.parentId || '',
      httpPort: instance.httpPort,
      httpsPort: instance.httpsPort,
      dashboardPort: instance.dashboardPort || '',
      dockerEnabled: instance.dockerEnabled || false,
      dockerNetwork: instance.dockerNetwork || '',
      dockerExposedByDefault: instance.dockerExposedByDefault || false,
      wafEnabled: instance.wafEnabled || false,
      wafMode: instance.wafMode || 'BLOCK',
      wafLevel: instance.wafLevel || 'MEDIUM',
    });
    setShowModal(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const data = {
      ...formData,
      httpPort: parseInt(formData.httpPort),
      httpsPort: parseInt(formData.httpsPort),
      dashboardPort: formData.dashboardPort ? parseInt(formData.dashboardPort) : null,
      parentId: formData.parentId || null,
      dockerNetwork: formData.dockerNetwork || null,
      wafEnabled: formData.wafEnabled,
      wafMode: formData.wafMode,
      wafLevel: formData.wafLevel,
    };

    if (editingInstance) {
      updateMutation.mutate({ id: editingInstance.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  const masterInstances = instances?.filter((i) => i.role === 'MASTER') || [];

  // Entry Points helpers
  const resetEpForm = () => {
    setEpFormData({
      name: '',
      port: '',
      transport: 'TCP',
      routingMode: 'HTTP',
      tlsEnabled: false,
      certResolver: '',
      proxyProtocol: false,
      forwardedHeaders: true,
      description: '',
    });
    setEditingEntryPoint(null);
  };

  const loadEntryPoints = async (instanceId) => {
    try {
      const res = await traefikApi.getEntryPoints(instanceId);
      setEntryPoints(res.data);
    } catch (error) {
      toast.error('Failed to load entry points');
    }
  };

  const openEntryPointsModal = (instance) => {
    setSelectedInstance(instance);
    setShowEntryPointsModal(true);
    loadEntryPoints(instance.id);
  };

  const handleEditEntryPoint = (ep) => {
    setEditingEntryPoint(ep);
    setEpFormData({
      name: ep.name,
      port: ep.port,
      transport: ep.transport,
      routingMode: ep.routingMode,
      tlsEnabled: ep.tlsEnabled,
      certResolver: ep.certResolver || '',
      proxyProtocol: ep.proxyProtocol,
      forwardedHeaders: ep.forwardedHeaders,
      description: ep.description || '',
    });
    setShowEntryPointForm(true);
  };

  const handleEpSubmit = (e) => {
    e.preventDefault();
    const data = {
      ...epFormData,
      port: parseInt(epFormData.port),
      certResolver: epFormData.certResolver || null,
      description: epFormData.description || null,
    };

    if (editingEntryPoint) {
      updateEntryPointMutation.mutate({
        instanceId: selectedInstance.id,
        epId: editingEntryPoint.id,
        data,
      });
    } else {
      createEntryPointMutation.mutate({
        instanceId: selectedInstance.id,
        data,
      });
    }
  };

  // Config Preview helpers
  const loadConfigPreview = async (instance) => {
    setSelectedInstance(instance);
    setConfigLoading(true);
    setShowConfigPreview(true);
    try {
      const res = await traefikApi.getConfigPreview(instance.id);
      setConfigPreview(res.data);
    } catch (error) {
      toast.error('Failed to load config preview');
      setConfigPreview(null);
    } finally {
      setConfigLoading(false);
    }
  };

  const getRoutingModeLabel = (mode) => {
    const labels = {
      HTTP: 'HTTP (Layer 7)',
      HTTPS: 'HTTPS (Layer 7)',
      TCP_PASSTHROUGH: 'TCP Passthrough',
      UDP_PASSTHROUGH: 'UDP Passthrough',
    };
    return labels[mode] || mode;
  };

  const getTransportColor = (transport) => {
    return transport === 'UDP' ? 'bg-orange-500/20 text-orange-300' : 'bg-blue-500/20 text-blue-300';
  };

  const getRoutingColor = (mode) => {
    const colors = {
      HTTP: 'bg-green-500/20 text-green-300',
      HTTPS: 'bg-emerald-500/20 text-emerald-300',
      TCP_PASSTHROUGH: 'bg-purple-500/20 text-purple-300',
      UDP_PASSTHROUGH: 'bg-amber-500/20 text-amber-300',
    };
    return colors[mode] || 'bg-gray-500/20 text-gray-300';
  };

  // Get WAF containers from instances with wafContainerName
  const wafContainers = instances?.filter(i => i.wafContainerName) || [];

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">Containers</h1>
          <p className="text-gray-400 mt-1">Manage your Traefik and WAF infrastructure</p>
        </div>
        <button
          onClick={() => {
            resetForm();
            setShowModal(true);
          }}
          className="flex items-center px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white"
        >
          <PlusIcon className="h-5 w-5 mr-2" />
          {activeTab === 'traefik' ? 'Add Traefik Instance' : 'Deploy WAF'}
        </button>
      </div>

      {/* Container Type Tabs */}
      <div className="flex space-x-1 mb-6 bg-gray-800 p-1 rounded-lg w-fit">
        <button
          onClick={() => setActiveTab('traefik')}
          className={`flex items-center px-4 py-2 rounded-md text-sm font-medium transition-colors ${
            activeTab === 'traefik'
              ? 'bg-primary-600 text-white'
              : 'text-gray-400 hover:text-white hover:bg-gray-700'
          }`}
        >
          <ServerStackIcon className="h-4 w-4 mr-2" />
          Traefik Instances ({instances?.length || 0})
        </button>
        <button
          onClick={() => setActiveTab('waf')}
          className={`flex items-center px-4 py-2 rounded-md text-sm font-medium transition-colors ${
            activeTab === 'waf'
              ? 'bg-amber-600 text-white'
              : 'text-gray-400 hover:text-white hover:bg-gray-700'
          }`}
        >
          <ShieldCheckIcon className="h-4 w-4 mr-2" />
          WAF Containers ({wafContainers.length})
        </button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500"></div>
        </div>
      ) : activeTab === 'traefik' ? (
        /* Traefik Instances Tab */
        instances?.length > 0 ? (
        <div className="grid gap-6">
          {instances.map((instance) => (
            <div
              key={instance.id}
              className="bg-gray-800 rounded-xl p-6 border border-gray-700"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-start">
                  <div
                    className={`p-3 rounded-lg mr-4 ${
                      instance.role === 'MASTER'
                        ? 'bg-purple-500/20'
                        : 'bg-blue-500/20'
                    }`}
                  >
                    <ServerStackIcon
                      className={`h-6 w-6 ${
                        instance.role === 'MASTER'
                          ? 'text-purple-400'
                          : 'text-blue-400'
                      }`}
                    />
                  </div>
                  <div>
                    <div className="flex items-center gap-3">
                      <h3 className="text-lg font-semibold text-white">
                        {instance.name}
                      </h3>
                      <span
                        className={`text-xs px-2 py-1 rounded ${
                          instance.role === 'MASTER'
                            ? 'bg-purple-500/20 text-purple-300'
                            : 'bg-blue-500/20 text-blue-300'
                        }`}
                      >
                        {instance.role}
                      </span>
                      <span
                        className={`flex items-center text-xs px-2 py-1 rounded ${
                          instance.status === 'RUNNING'
                            ? 'bg-green-500/20 text-green-300'
                            : instance.status === 'STOPPED'
                            ? 'bg-red-500/20 text-red-300'
                            : 'bg-gray-500/20 text-gray-300'
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full mr-1.5 ${
                            instance.status === 'RUNNING'
                              ? 'bg-green-400'
                              : instance.status === 'STOPPED'
                              ? 'bg-red-400'
                              : 'bg-gray-400'
                          }`}
                        />
                        {instance.status}
                      </span>
                    </div>
                    {instance.description && (
                      <p className="text-gray-400 text-sm mt-1">
                        {instance.description}
                      </p>
                    )}
                    <div className="flex gap-4 mt-2 text-sm text-gray-400">
                      {instance.role === 'MASTER' && (
                        <>
                          <span>HTTP: {instance.httpPort}</span>
                          <span>HTTPS: {instance.httpsPort}</span>
                          {instance.dashboardPort && (
                            <span>Dashboard: {instance.dashboardPort}</span>
                          )}
                        </>
                      )}
                      <span>Domains: {instance.domains?.length || 0}</span>
                      {instance.dockerEnabled && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-500/20 text-blue-300">
                          🐳 Docker: {instance.dockerNetwork || 'default'}
                        </span>
                      )}
                      {instance.wafEnabled && instance.role === 'DISPATCHER' && (
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded ${
                          instance.wafContainerName
                            ? 'bg-green-500/20 text-green-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}>
                          🛡️ WAF {instance.wafContainerName ? '(Active)' : '(Not deployed)'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {/* Start/Stop buttons */}
                  {instance.status === 'RUNNING' ? (
                    <button
                      onClick={() => stopMutation.mutate(instance.id)}
                      disabled={stopMutation.isPending}
                      className="p-2 text-red-400 hover:bg-red-500/20 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      title="Stop"
                    >
                      <StopIcon className={`h-5 w-5 ${stopMutation.isPending ? 'animate-pulse' : ''}`} />
                    </button>
                  ) : (
                    <button
                      onClick={() => startMutation.mutate(instance.id)}
                      disabled={instance.status === 'PENDING' || startMutation.isPending}
                      className="p-2 text-green-400 hover:bg-green-500/20 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      title={instance.status === 'PENDING' ? 'Deploy first' : 'Start'}
                    >
                      <PlayIcon className={`h-5 w-5 ${startMutation.isPending ? 'animate-pulse' : ''}`} />
                    </button>
                  )}
                  <button
                    onClick={() => openEntryPointsModal(instance)}
                    className="p-2 text-yellow-400 hover:bg-yellow-500/20 rounded-lg transition-colors"
                    title="Entry Points"
                  >
                    <BoltIcon className="h-5 w-5" />
                  </button>
                  {/* WAF Deploy/Undeploy button - only for dispatchers with WAF enabled */}
                  {instance.role === 'DISPATCHER' && instance.wafEnabled && (
                    instance.wafContainerName ? (
                      <button
                        onClick={() => {
                          if (confirm('Remove WAF container? Traffic will go directly to dispatcher.')) {
                            undeployWafMutation.mutate(instance.id);
                          }
                        }}
                        disabled={undeployWafMutation.isPending}
                        className="p-2 text-red-400 hover:bg-red-500/20 rounded-lg transition-colors disabled:opacity-50"
                        title="Remove WAF Container"
                      >
                        <ShieldCheckIcon className={`h-5 w-5 ${undeployWafMutation.isPending ? 'animate-pulse' : ''}`} />
                      </button>
                    ) : (
                      <button
                        onClick={() => deployWafMutation.mutate(instance.id)}
                        disabled={deployWafMutation.isPending}
                        className="p-2 text-amber-400 hover:bg-amber-500/20 rounded-lg transition-colors disabled:opacity-50"
                        title="Deploy WAF Container"
                      >
                        <ShieldCheckIcon className={`h-5 w-5 ${deployWafMutation.isPending ? 'animate-spin' : ''}`} />
                      </button>
                    )
                  )}
                  <button
                    onClick={() => {
                      setLogsInstance(instance);
                      setShowLogsModal(true);
                    }}
                    className="p-2 text-orange-400 hover:bg-orange-500/20 rounded-lg transition-colors"
                    title="View Logs"
                  >
                    <CommandLineIcon className="h-5 w-5" />
                  </button>
                  <button
                    onClick={() => loadConfigPreview(instance)}
                    className="p-2 text-cyan-400 hover:bg-cyan-500/20 rounded-lg transition-colors"
                    title="Preview Config"
                  >
                    <DocumentTextIcon className="h-5 w-5" />
                  </button>
                  <button
                    onClick={() => generateConfigMutation.mutate(instance.id)}
                    disabled={generateConfigMutation.isPending}
                    className="p-2 text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors disabled:opacity-50"
                    title="Generate Config"
                  >
                    <ArrowPathIcon className={`h-5 w-5 ${generateConfigMutation.isPending ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    onClick={() => deployMutation.mutate(instance.id)}
                    disabled={deployMutation.isPending}
                    className="p-2 text-purple-400 hover:bg-purple-500/20 rounded-lg transition-colors disabled:opacity-50"
                    title="Deploy"
                  >
                    <CogIcon className={`h-5 w-5 ${deployMutation.isPending ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    onClick={() => {
                      if (confirm('Mettre à jour cette instance vers la dernière version de Traefik ?\n\nCela va:\n1. Télécharger la dernière image\n2. Arrêter le conteneur\n3. Supprimer l\'ancien conteneur\n4. Créer et démarrer un nouveau conteneur')) {
                        updateContainerMutation.mutate(instance.id);
                      }
                    }}
                    disabled={updateContainerMutation.isPending || instance.status === 'PENDING'}
                    className="p-2 text-emerald-400 hover:bg-emerald-500/20 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    title="Mettre à jour Traefik"
                  >
                    <ArrowUpCircleIcon className={`h-5 w-5 ${updateContainerMutation.isPending ? 'animate-pulse' : ''}`} />
                  </button>
                  <button
                    onClick={() => handleEdit(instance)}
                    className="p-2 text-gray-400 hover:bg-gray-700 rounded-lg transition-colors"
                    title="Edit"
                  >
                    <PencilIcon className="h-5 w-5" />
                  </button>
                  <button
                    onClick={() => {
                      if (confirm('Delete this instance?')) {
                        deleteMutation.mutate(instance.id);
                      }
                    }}
                    disabled={instance.status === 'RUNNING' || deleteMutation.isPending}
                    className="p-2 text-red-400 hover:bg-red-500/20 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    title={instance.status === 'RUNNING' ? 'Stop first' : 'Delete'}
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
            <ServerStackIcon className="h-12 w-12 text-gray-500 mx-auto mb-4" />
            <p className="text-gray-400">No Traefik instances yet</p>
            <button
              onClick={() => setShowModal(true)}
              className="mt-4 text-primary-400 hover:text-primary-300"
            >
              Create your first instance
            </button>
          </div>
        )
      ) : (
        /* WAF Containers Tab */
        wafContainers.length > 0 ? (
          <div className="grid gap-6">
            {wafContainers.map((instance) => (
              <div
                key={`waf-${instance.id}`}
                className="bg-gray-800 rounded-xl p-6 border border-amber-500/30"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-start">
                    <div className="p-3 rounded-lg mr-4 bg-amber-500/20">
                      <ShieldCheckIcon className="h-6 w-6 text-amber-400" />
                    </div>
                    <div>
                      <div className="flex items-center gap-3">
                        <h3 className="text-lg font-semibold text-white">
                          {instance.wafContainerName}
                        </h3>
                        <span className="text-xs px-2 py-1 rounded bg-amber-500/20 text-amber-300">
                          WAF
                        </span>
                        <span className={`text-xs px-2 py-1 rounded ${getWafModeColor(instance.wafMode)}`}>
                          {instance.wafMode}
                        </span>
                        <span className="text-xs px-2 py-1 rounded bg-gray-500/20 text-gray-300">
                          {instance.wafLevel}
                        </span>
                      </div>
                      <p className="text-sm text-gray-400 mt-1">
                        Protecting: {instance.name} (Dispatcher)
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => undeployWafMutation.mutate(instance.id)}
                      disabled={undeployWafMutation.isPending}
                      className="p-2 text-red-400 hover:bg-red-500/20 rounded-lg transition-colors"
                      title="Remove WAF"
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
            <ShieldCheckIcon className="h-12 w-12 text-gray-500 mx-auto mb-4" />
            <p className="text-gray-400">No WAF containers deployed</p>
            <p className="text-sm text-gray-500 mt-2">
              Enable WAF on a Dispatcher to deploy a WAF container
            </p>
          </div>
        )
      )}

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-xl p-6 w-full max-w-md border border-gray-700">
            <h2 className="text-xl font-semibold text-white mb-4">
              {editingInstance ? 'Edit Instance' : 'New Traefik Instance'}
            </h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-1">Name</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                  required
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
              <div>
                <label className="block text-sm text-gray-400 mb-1">Role</label>
                <select
                  value={formData.role}
                  onChange={(e) =>
                    setFormData({ ...formData, role: e.target.value })
                  }
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                >
                  <option value="MASTER">Master (Entrypoint)</option>
                  <option value="DISPATCHER">Dispatcher</option>
                </select>
              </div>
              {formData.role === 'DISPATCHER' && masterInstances.length > 0 && (
                <div>
                  <label className="block text-sm text-gray-400 mb-1">
                    Parent Instance
                  </label>
                  <select
                    value={formData.parentId}
                    onChange={(e) =>
                      setFormData({ ...formData, parentId: e.target.value })
                    }
                    className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                  >
                    <option value="">None</option>
                    {masterInstances.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Show ports only for MASTER role */}
              {formData.role === 'MASTER' ? (
                <>
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">
                      HTTP Port
                    </label>
                    <input
                      type="number"
                      value={formData.httpPort}
                      onChange={(e) =>
                        setFormData({ ...formData, httpPort: e.target.value })
                      }
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">
                      HTTPS Port
                    </label>
                    <input
                      type="number"
                      value={formData.httpsPort}
                      onChange={(e) =>
                        setFormData({ ...formData, httpsPort: e.target.value })
                      }
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">
                      Dashboard
                    </label>
                    <input
                      type="number"
                      value={formData.dashboardPort}
                      onChange={(e) =>
                        setFormData({ ...formData, dashboardPort: e.target.value })
                      }
                      placeholder="Optional"
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    />
                  </div>
                </div>

                {/* Docker Provider Section */}
                <div className="border-t border-gray-700 pt-4 mt-4">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h4 className="text-sm font-medium text-gray-300 flex items-center gap-2">
                        <span className="text-xl">🐳</span> Docker Provider
                      </h4>
                      <p className="text-xs text-gray-500">Auto-découverte des conteneurs via labels Docker</p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.dockerEnabled}
                        onChange={(e) => setFormData({ ...formData, dockerEnabled: e.target.checked })}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary-600"></div>
                    </label>
                  </div>

                  {formData.dockerEnabled && (
                    <div className="space-y-3 bg-gray-800/50 rounded-lg p-4">
                      <div>
                        <label className="block text-sm text-gray-400 mb-1">
                          Réseau Docker
                        </label>
                        <input
                          type="text"
                          value={formData.dockerNetwork}
                          onChange={(e) => setFormData({ ...formData, dockerNetwork: e.target.value })}
                          placeholder="traefik_default, traefik_network, etc."
                          className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                        />
                        <p className="text-xs text-gray-500 mt-1">
                          Le réseau Docker où se trouvent les conteneurs à découvrir
                        </p>
                      </div>
                      <label className="flex items-center gap-2 text-sm text-gray-300">
                        <input
                          type="checkbox"
                          checked={formData.dockerExposedByDefault}
                          onChange={(e) => setFormData({ ...formData, dockerExposedByDefault: e.target.checked })}
                          className="rounded bg-gray-700 border-gray-600 text-primary-600 focus:ring-primary-500"
                        />
                        Exposer les conteneurs par défaut
                        <span className="text-xs text-gray-500">(non recommandé)</span>
                      </label>
                    </div>
                  )}
                </div>
                </>
              ) : (
                <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4">
                  <div className="flex items-start gap-3">
                    <svg className="h-5 w-5 text-blue-400 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <div className="flex-1">
                      <h4 className="text-blue-400 font-semibold mb-1">Internal Dispatcher</h4>
                      <p className="text-sm text-gray-300">
                        This dispatcher is connected to a Master instance. It doesn't need public ports or entry points.
                      </p>
                      <p className="text-sm text-gray-400 mt-2">
                        <strong>How it works:</strong> The Master handles TLS termination and Let's Encrypt certificates for all domains, then routes HTTP traffic internally to this dispatcher on port 80.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Docker Provider Section - Available for all dispatchers */}
              {formData.role === 'DISPATCHER' && formData.parentId && (
                <div className="border-t border-gray-700 pt-4 mt-4">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h4 className="text-sm font-medium text-gray-300 flex items-center gap-2">
                        <span className="text-xl">🐳</span> Docker Provider
                      </h4>
                      <p className="text-xs text-gray-500">Auto-découverte des conteneurs via labels Docker</p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.dockerEnabled}
                        onChange={(e) => setFormData({ ...formData, dockerEnabled: e.target.checked })}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary-600"></div>
                    </label>
                  </div>

                  {formData.dockerEnabled && (
                    <div className="space-y-3 bg-gray-800/50 rounded-lg p-4">
                      <div>
                        <label className="block text-sm text-gray-400 mb-1">
                          Réseau Docker
                        </label>
                        <input
                          type="text"
                          value={formData.dockerNetwork}
                          onChange={(e) => setFormData({ ...formData, dockerNetwork: e.target.value })}
                          placeholder="traefik_default, traefik_network, etc."
                          className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                        />
                        <p className="text-xs text-gray-500 mt-1">
                          Le réseau Docker où se trouvent les conteneurs à découvrir (ex: Netbird)
                        </p>
                      </div>
                      <label className="flex items-center gap-2 text-sm text-gray-300">
                        <input
                          type="checkbox"
                          checked={formData.dockerExposedByDefault}
                          onChange={(e) => setFormData({ ...formData, dockerExposedByDefault: e.target.checked })}
                          className="rounded bg-gray-700 border-gray-600 text-primary-600 focus:ring-primary-500"
                        />
                        Exposer les conteneurs par défaut
                        <span className="text-xs text-gray-500">(non recommandé)</span>
                      </label>
                    </div>
                  )}
                </div>
              )}

              {/* WAF Container (ModSecurity) Section - Only for Dispatchers */}
              {formData.role === 'DISPATCHER' && (
                <div className="border-t border-gray-700 pt-4 mt-4">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h4 className="text-sm font-medium text-gray-300 flex items-center gap-2">
                        <span className="text-xl">🛡️</span> WAF Container (ModSecurity)
                      </h4>
                      <p className="text-xs text-gray-500">NGINX + ModSecurity v3 + OWASP CRS between Master and Dispatcher</p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.wafEnabled}
                        onChange={(e) => setFormData({ ...formData, wafEnabled: e.target.checked })}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600"></div>
                    </label>
                  </div>
                  {formData.wafEnabled && (
                    <div className="space-y-3 bg-gray-800/50 rounded-lg p-4">
                      <div>
                        <label className="block text-sm text-gray-400 mb-1">WAF Mode</label>
                        <select
                          value={formData.wafMode}
                          onChange={(e) => setFormData({ ...formData, wafMode: e.target.value })}
                          className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                        >
                          <option value="BLOCK">Block (Stop malicious requests)</option>
                          <option value="DETECT">Detect only (Log but allow)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm text-gray-400 mb-1">Paranoia Level</label>
                        <select
                          value={formData.wafLevel}
                          onChange={(e) => setFormData({ ...formData, wafLevel: e.target.value })}
                          className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                        >
                          <option value="LOW">Level 1 - Low (Minimal false positives)</option>
                          <option value="MEDIUM">Level 2 - Medium (Recommended)</option>
                          <option value="HIGH">Level 3 - High (More aggressive)</option>
                          <option value="PARANOID">Level 4 - Paranoid (Maximum security)</option>
                        </select>
                      </div>
                      <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3 text-sm text-amber-200">
                        <strong>Architecture:</strong> Master → WAF (NGINX + ModSecurity) → Dispatcher
                        <br />
                        <span className="text-xs text-gray-400">
                          A dedicated WAF container with OWASP CRS rules will be deployed. Deploy it after saving using the shield button.
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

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
                  {editingInstance ? 'Update' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Entry Points Modal */}
      {showEntryPointsModal && selectedInstance && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-xl p-6 w-full max-w-3xl border border-gray-700 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-white">
                Entry Points - {selectedInstance.name}
              </h2>
              <button
                onClick={() => {
                  setShowEntryPointsModal(false);
                  setSelectedInstance(null);
                  setShowEntryPointForm(false);
                  resetEpForm();
                }}
                className="p-1 text-gray-400 hover:text-white"
              >
                <XMarkIcon className="h-6 w-6" />
              </button>
            </div>

            {/* Entry Points List */}
            {!showEntryPointForm && (
              <>
                {/* Show info message for internal dispatchers */}
                {selectedInstance.role === 'DISPATCHER' && selectedInstance.parentId ? (
                  <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-6">
                    <div className="flex items-start gap-4">
                      <svg className="h-6 w-6 text-blue-400 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <div className="flex-1">
                        <h3 className="text-blue-400 font-semibold text-lg mb-2">Internal Dispatcher - No Entry Points Needed</h3>
                        <p className="text-gray-300 mb-3">
                          This dispatcher is connected to a <strong>Master instance</strong>. Entry points are not needed because:
                        </p>
                        <ul className="list-disc list-inside text-gray-300 space-y-2 mb-4">
                          <li>The Master instance handles all TLS termination and Let's Encrypt certificates</li>
                          <li>Traffic is routed internally via HTTP (no public ports exposed)</li>
                          <li>All domains assigned to this dispatcher are managed by the Master</li>
                        </ul>
                        <div className="bg-gray-800/50 rounded p-3 text-sm text-gray-400">
                          <strong className="text-gray-300">Architecture:</strong> Internet → Master:443 (TLS) → Dispatcher:80 (HTTP internal)
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex gap-2 mb-4">
                      <button
                        onClick={() => setShowEntryPointForm(true)}
                        className="flex items-center px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white text-sm"
                      >
                        <PlusIcon className="h-4 w-4 mr-2" />
                        Add Entry Point
                      </button>
                      <button
                        onClick={() => createDefaultEpMutation.mutate(selectedInstance.id)}
                        className="px-4 py-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors text-white text-sm"
                      >
                        Create Defaults (web/websecure)
                      </button>
                    </div>

                    {entryPoints.length === 0 ? (
                      <div className="text-center py-8 text-gray-400">
                        <BoltIcon className="h-10 w-10 mx-auto mb-2 opacity-50" />
                        <p>No entry points configured</p>
                        <p className="text-sm mt-1">Add entry points to define how traffic enters Traefik</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {entryPoints.map((ep) => (
                          <div
                            key={ep.id}
                            className="bg-gray-700/50 rounded-lg p-4 border border-gray-600"
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-3">
                                <div className="font-semibold text-white">{ep.name}</div>
                                <span className={`text-xs px-2 py-0.5 rounded ${getTransportColor(ep.transport)}`}>
                                  {ep.transport}
                                </span>
                                <span className={`text-xs px-2 py-0.5 rounded ${getRoutingColor(ep.routingMode)}`}>
                                  {getRoutingModeLabel(ep.routingMode)}
                                </span>
                                {ep.tlsEnabled && (
                                  <span className="text-xs px-2 py-0.5 rounded bg-green-500/20 text-green-300">
                                    TLS
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-gray-400 font-mono">:{ep.port}</span>
                                <button
                                  onClick={() => handleEditEntryPoint(ep)}
                                  className="p-1 text-gray-400 hover:text-white"
                                >
                                  <PencilIcon className="h-4 w-4" />
                                </button>
                                <button
                                  onClick={() => {
                                    if (confirm('Delete this entry point?')) {
                                      deleteEntryPointMutation.mutate({
                                        instanceId: selectedInstance.id,
                                        epId: ep.id,
                                      });
                                    }
                                  }}
                                  className="p-1 text-red-400 hover:text-red-300"
                                >
                                  <TrashIcon className="h-4 w-4" />
                                </button>
                              </div>
                            </div>
                            {ep.description && (
                              <p className="text-gray-400 text-sm mt-2">{ep.description}</p>
                            )}
                            <div className="flex gap-4 mt-2 text-xs text-gray-500">
                              {ep.proxyProtocol && <span>Proxy Protocol</span>}
                              {ep.forwardedHeaders && <span>Forwarded Headers</span>}
                              {ep.certResolver && <span>Cert: {ep.certResolver}</span>}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {/* Entry Point Form */}
            {showEntryPointForm && (
              <form onSubmit={handleEpSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">Name</label>
                    <input
                      type="text"
                      value={epFormData.name}
                      onChange={(e) => setEpFormData({ ...epFormData, name: e.target.value })}
                      placeholder="e.g., web, websecure, netbird"
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">Port</label>
                    <input
                      type="number"
                      value={epFormData.port}
                      onChange={(e) => setEpFormData({ ...epFormData, port: e.target.value })}
                      placeholder="80"
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">Transport Protocol</label>
                    <select
                      value={epFormData.transport}
                      onChange={(e) => setEpFormData({ ...epFormData, transport: e.target.value })}
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    >
                      <option value="TCP">TCP</option>
                      <option value="UDP">UDP</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">Routing Mode</label>
                    <select
                      value={epFormData.routingMode}
                      onChange={(e) => {
                        const newMode = e.target.value;
                        // Auto-set transport to UDP for UDP_PASSTHROUGH
                        const newTransport = newMode === 'UDP_PASSTHROUGH' ? 'UDP' : 'TCP';
                        setEpFormData({ ...epFormData, routingMode: newMode, transport: newTransport });
                      }}
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    >
                      <option value="HTTP">HTTP (Layer 7)</option>
                      <option value="HTTPS">HTTPS (Layer 7)</option>
                      <option value="TCP_PASSTHROUGH">TCP Passthrough</option>
                      <option value="UDP_PASSTHROUGH">UDP Passthrough</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-sm text-gray-400 mb-1">Description</label>
                  <input
                    type="text"
                    value={epFormData.description}
                    onChange={(e) => setEpFormData({ ...epFormData, description: e.target.value })}
                    placeholder="Optional description"
                    className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                  />
                </div>

                <div className="border-t border-gray-700 pt-4">
                  <h4 className="text-sm font-medium text-gray-300 mb-3">TLS & Security Options</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={epFormData.tlsEnabled}
                        onChange={(e) => setEpFormData({ ...epFormData, tlsEnabled: e.target.checked })}
                        className="rounded border-gray-600 bg-gray-700 text-primary-500 focus:ring-primary-500"
                      />
                      <span className="text-sm text-gray-300">Enable TLS</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={epFormData.proxyProtocol}
                        onChange={(e) => setEpFormData({ ...epFormData, proxyProtocol: e.target.checked })}
                        className="rounded border-gray-600 bg-gray-700 text-primary-500 focus:ring-primary-500"
                      />
                      <span className="text-sm text-gray-300">Proxy Protocol</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={epFormData.forwardedHeaders}
                        onChange={(e) => setEpFormData({ ...epFormData, forwardedHeaders: e.target.checked })}
                        className="rounded border-gray-600 bg-gray-700 text-primary-500 focus:ring-primary-500"
                      />
                      <span className="text-sm text-gray-300">Forwarded Headers</span>
                    </label>
                  </div>
                  {epFormData.tlsEnabled && (
                    <div className="mt-3">
                      <label className="block text-sm text-gray-400 mb-1">Certificate Resolver</label>
                      <input
                        type="text"
                        value={epFormData.certResolver}
                        onChange={(e) => setEpFormData({ ...epFormData, certResolver: e.target.value })}
                        placeholder="e.g., letsencrypt"
                        className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                      />
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-3 mt-6">
                  <button
                    type="button"
                    onClick={() => {
                      setShowEntryPointForm(false);
                      resetEpForm();
                    }}
                    className="px-4 py-2 text-gray-400 hover:text-white transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white"
                  >
                    {editingEntryPoint ? 'Update' : 'Create'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Config Preview Modal */}
      {showConfigPreview && selectedInstance && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-xl p-6 w-full max-w-4xl border border-gray-700 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-white">
                Config Preview - {selectedInstance.name}
              </h2>
              <button
                onClick={() => {
                  setShowConfigPreview(false);
                  setSelectedInstance(null);
                  setConfigPreview(null);
                }}
                className="p-1 text-gray-400 hover:text-white"
              >
                <XMarkIcon className="h-6 w-6" />
              </button>
            </div>

            {configLoading ? (
              <div className="flex justify-center py-12">
                <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500"></div>
              </div>
            ) : configPreview ? (
              <div className="space-y-6">
                {/* Static Config */}
                <div>
                  <h3 className="text-lg font-medium text-white mb-2 flex items-center gap-2">
                    <span className="w-3 h-3 rounded bg-blue-500"></span>
                    traefik.yml (Static Config)
                  </h3>
                  <pre className="bg-gray-900 rounded-lg p-4 overflow-x-auto text-sm text-gray-300 font-mono border border-gray-700">
                    {configPreview.staticConfig}
                  </pre>
                </div>

                {/* Dynamic Config */}
                <div>
                  <h3 className="text-lg font-medium text-white mb-2 flex items-center gap-2">
                    <span className="w-3 h-3 rounded bg-green-500"></span>
                    dynamic.yml (Dynamic Config)
                  </h3>
                  <pre className="bg-gray-900 rounded-lg p-4 overflow-x-auto text-sm text-gray-300 font-mono border border-gray-700">
                    {configPreview.dynamicConfig}
                  </pre>
                </div>

                {/* Docker Compose */}
                <div>
                  <h3 className="text-lg font-medium text-white mb-2 flex items-center gap-2">
                    <span className="w-3 h-3 rounded bg-purple-500"></span>
                    docker-compose.yml
                  </h3>
                  <pre className="bg-gray-900 rounded-lg p-4 overflow-x-auto text-sm text-gray-300 font-mono border border-gray-700">
                    {configPreview.dockerCompose}
                  </pre>
                </div>
              </div>
            ) : (
              <div className="text-center py-8 text-gray-400">
                <p>Failed to load config preview</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Logs Modal */}
      {showLogsModal && logsInstance && (
        <LogsModal
          instance={logsInstance}
          onClose={() => {
            setShowLogsModal(false);
            setLogsInstance(null);
          }}
        />
      )}
    </div>
  );
}
