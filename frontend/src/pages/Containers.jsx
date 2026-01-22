import { useState, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { traefikApi, containerUpdatesApi } from '../services/api';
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
  EllipsisVerticalIcon,
  ChevronDownIcon,
  CheckCircleIcon,
  XCircleIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  ShieldExclamationIcon,
  ArrowDownTrayIcon,
  ArrowsRightLeftIcon,
  InformationCircleIcon,
} from '@heroicons/react/24/outline';

// Status badge component
const StatusBadge = ({ status }) => {
  const config = {
    RUNNING: { icon: CheckCircleIcon, bg: 'bg-green-500/20', text: 'text-green-400', dot: 'bg-green-400', label: 'Running' },
    STOPPED: { icon: XCircleIcon, bg: 'bg-red-500/20', text: 'text-red-400', dot: 'bg-red-400', label: 'Stopped' },
    PENDING: { icon: ClockIcon, bg: 'bg-gray-500/20', text: 'text-gray-400', dot: 'bg-gray-400', label: 'Not deployed' },
  };
  const c = config[status] || config.PENDING;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${c.bg} ${c.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${c.dot} animate-pulse`} />
      {c.label}
    </span>
  );
};

// Role badge component
const RoleBadge = ({ role }) => {
  const isMaster = role === 'MASTER';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
      isMaster ? 'bg-purple-500/20 text-purple-300' : 'bg-blue-500/20 text-blue-300'
    }`}>
      {isMaster ? 'Master' : 'Dispatcher'}
    </span>
  );
};

// Action dropdown menu
const ActionMenu = ({ instance, onAction, isLoading }) => {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const actions = [
    { key: 'logs', label: 'View Logs', icon: CommandLineIcon, color: 'text-orange-400' },
    { key: 'config', label: 'Preview Config', icon: DocumentTextIcon, color: 'text-cyan-400' },
    { key: 'generate', label: 'Generate Config', icon: ArrowPathIcon, color: 'text-blue-400' },
    { key: 'entrypoints', label: 'Entry Points', icon: BoltIcon, color: 'text-yellow-400' },
    { type: 'divider' },
    { key: 'update', label: 'Update Traefik', icon: ArrowUpCircleIcon, color: 'text-emerald-400', disabled: instance.status === 'PENDING' },
    { key: 'edit', label: 'Edit Instance', icon: PencilIcon, color: 'text-gray-400' },
    { type: 'divider' },
    { key: 'delete', label: 'Delete', icon: TrashIcon, color: 'text-red-400', disabled: instance.status === 'RUNNING' },
  ];

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg transition-colors"
      >
        <EllipsisVerticalIcon className="h-5 w-5" />
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-1 w-48 bg-gray-800 border border-gray-700 rounded-lg shadow-xl z-50 py-1">
          {actions.map((action, i) =>
            action.type === 'divider' ? (
              <div key={i} className="my-1 border-t border-gray-700" />
            ) : (
              <button
                key={action.key}
                onClick={() => {
                  setIsOpen(false);
                  onAction(action.key);
                }}
                disabled={action.disabled || isLoading}
                className={`w-full flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed ${action.color}`}
              >
                <action.icon className="h-4 w-4" />
                {action.label}
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
};

// WAF mode colors helper
const getWafModeColor = (mode) => {
  switch (mode) {
    case 'BLOCK': return 'bg-red-500/20 text-red-300';
    case 'DETECT': return 'bg-yellow-500/20 text-yellow-300';
    default: return 'bg-gray-500/20 text-gray-300';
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
    dockerEnabled: false,
    dockerNetwork: '',
    dockerExposedByDefault: false,
    wafEnabled: false,
    wafMode: 'BLOCK',
    wafLevel: 'MEDIUM',
  });

  const [activeTab, setActiveTab] = useState('traefik');
  const [showEntryPointsModal, setShowEntryPointsModal] = useState(false);
  const [selectedInstance, setSelectedInstance] = useState(null);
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
  const [showConfigPreview, setShowConfigPreview] = useState(false);
  const [configPreview, setConfigPreview] = useState(null);
  const [configLoading, setConfigLoading] = useState(false);

  // WAF Exclusions state
  const [showExclusionsModal, setShowExclusionsModal] = useState(false);
  const [exclusionsInstance, setExclusionsInstance] = useState(null);
  const [exclusions, setExclusions] = useState([]);
  const [exclusionPresets, setExclusionPresets] = useState([]);
  const [newExclusion, setNewExclusion] = useState({ path: '', ruleIds: '', description: '' });

  const { data: instances, isLoading } = useQuery({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res) => res.data),
  });

  // Fetch update logs (real-time polling every 10 seconds)
  const { data: updateLogs } = useQuery({
    queryKey: ['container-update-logs'],
    queryFn: () => containerUpdatesApi.getLogs({ limit: 50 }).then((r) => r.data),
    refetchInterval: activeTab === 'updates' ? 10000 : false, // Only poll when tab is active
  });

  // Fetch update status
  const { data: updateStatus } = useQuery({
    queryKey: ['container-update-status'],
    queryFn: () => containerUpdatesApi.getStatus().then((r) => r.data),
    refetchInterval: activeTab === 'updates' ? 10000 : false,
  });

  // Mutations
  const createMutation = useMutation({
    mutationFn: (data) => traefikApi.createInstance(data),
    onSuccess: () => {
      toast.success('Instance created');
      queryClient.invalidateQueries(['traefik-instances']);
      setShowModal(false);
      resetForm();
    },
    onError: (error) => toast.error(error.response?.data?.error || 'Failed to create'),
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
    onError: (error) => toast.error(error.response?.data?.error || 'Failed to delete'),
  });

  const deployMutation = useMutation({
    mutationFn: (id) => traefikApi.deploy(id),
    onSuccess: () => {
      toast.success('Instance deployed');
      queryClient.invalidateQueries(['traefik-instances']);
    },
    onError: (error) => toast.error(error.response?.data?.error || 'Failed to deploy'),
  });

  const startMutation = useMutation({
    mutationFn: (id) => traefikApi.start(id),
    onSuccess: () => {
      toast.success('Instance started');
      queryClient.invalidateQueries(['traefik-instances']);
    },
    onError: (error) => toast.error(error.response?.data?.error || 'Failed to start'),
  });

  const stopMutation = useMutation({
    mutationFn: (id) => traefikApi.stop(id),
    onSuccess: () => {
      toast.success('Instance stopped');
      queryClient.invalidateQueries(['traefik-instances']);
    },
    onError: (error) => toast.error(error.response?.data?.error || 'Failed to stop'),
  });

  const generateConfigMutation = useMutation({
    mutationFn: (id) => traefikApi.generateConfig(id),
    onSuccess: () => toast.success('Config generated'),
    onError: (error) => toast.error(error.response?.data?.error || 'Failed to generate config'),
  });

  const updateContainerMutation = useMutation({
    mutationFn: (id) => traefikApi.update(id),
    onSuccess: (data) => {
      toast.success(data.data?.message || 'Updated to latest version');
      queryClient.invalidateQueries(['traefik-instances']);
    },
    onError: (error) => toast.error(error.response?.data?.error || 'Failed to update'),
  });

  const createEntryPointMutation = useMutation({
    mutationFn: ({ instanceId, data }) => traefikApi.createEntryPoint(instanceId, data),
    onSuccess: () => {
      toast.success('Entry point created');
      loadEntryPoints(selectedInstance.id);
      setShowEntryPointForm(false);
      resetEpForm();
    },
    onError: (error) => toast.error(error.response?.data?.error || 'Failed to create'),
  });

  const updateEntryPointMutation = useMutation({
    mutationFn: ({ instanceId, epId, data }) => traefikApi.updateEntryPoint(instanceId, epId, data),
    onSuccess: () => {
      toast.success('Entry point updated');
      loadEntryPoints(selectedInstance.id);
      setShowEntryPointForm(false);
      resetEpForm();
    },
    onError: (error) => toast.error(error.response?.data?.error || 'Failed to update'),
  });

  const deleteEntryPointMutation = useMutation({
    mutationFn: ({ instanceId, epId }) => traefikApi.deleteEntryPoint(instanceId, epId),
    onSuccess: () => {
      toast.success('Entry point deleted');
      loadEntryPoints(selectedInstance.id);
    },
    onError: (error) => toast.error(error.response?.data?.error || 'Failed to delete'),
  });

  const createDefaultEpMutation = useMutation({
    mutationFn: (instanceId) => traefikApi.createDefaultEntryPoints(instanceId),
    onSuccess: () => {
      toast.success('Default entry points created');
      loadEntryPoints(selectedInstance.id);
    },
    onError: (error) => toast.error(error.response?.data?.error || 'Failed to create defaults'),
  });

  const deployWafMutation = useMutation({
    mutationFn: (id) => traefikApi.deployWaf(id),
    onSuccess: () => {
      toast.success('WAF deployed');
      queryClient.invalidateQueries(['traefik-instances']);
    },
    onError: (error) => toast.error(error.response?.data?.error || 'Failed to deploy WAF'),
  });

  const undeployWafMutation = useMutation({
    mutationFn: (id) => traefikApi.undeployWaf(id),
    onSuccess: () => {
      toast.success('WAF removed');
      queryClient.invalidateQueries(['traefik-instances']);
    },
    onError: (error) => toast.error(error.response?.data?.error || 'Failed to remove WAF'),
  });

  const updateExclusionsMutation = useMutation({
    mutationFn: ({ id, exclusions }) => traefikApi.updateWafExclusions(id, exclusions),
    onSuccess: () => {
      toast.success('Exclusions updated');
      queryClient.invalidateQueries(['traefik-instances']);
      setShowExclusionsModal(false);
    },
    onError: (error) => toast.error(error.response?.data?.error || 'Failed to update exclusions'),
  });

  const resetForm = () => {
    setFormData({
      name: '', description: '', role: 'DISPATCHER', parentId: '',
      httpPort: 80, httpsPort: 443, dashboardPort: '',
      dockerEnabled: false, dockerNetwork: '', dockerExposedByDefault: false,
      wafEnabled: false, wafMode: 'BLOCK', wafLevel: 'MEDIUM',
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
    };
    if (editingInstance) {
      updateMutation.mutate({ id: editingInstance.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  const handleAction = (instance, action) => {
    switch (action) {
      case 'logs':
        setLogsInstance(instance);
        setShowLogsModal(true);
        break;
      case 'config':
        loadConfigPreview(instance);
        break;
      case 'generate':
        generateConfigMutation.mutate(instance.id);
        break;
      case 'entrypoints':
        openEntryPointsModal(instance);
        break;
      case 'update':
        if (confirm('Update to latest Traefik version?\n\nThis will:\n1. Pull latest image\n2. Stop container\n3. Remove old container\n4. Create and start new container')) {
          updateContainerMutation.mutate(instance.id);
        }
        break;
      case 'edit':
        handleEdit(instance);
        break;
      case 'delete':
        if (confirm('Delete this instance?')) {
          deleteMutation.mutate(instance.id);
        }
        break;
    }
  };

  const masterInstances = instances?.filter((i) => i.role === 'MASTER') || [];
  const wafContainers = instances?.filter(i => i.wafContainerName) || [];

  const resetEpForm = () => {
    setEpFormData({
      name: '', port: '', transport: 'TCP', routingMode: 'HTTP',
      tlsEnabled: false, certResolver: '', proxyProtocol: false,
      forwardedHeaders: true, description: '',
    });
    setEditingEntryPoint(null);
  };

  const loadEntryPoints = async (instanceId) => {
    try {
      const res = await traefikApi.getEntryPoints(instanceId);
      setEntryPoints(res.data);
    } catch {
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
      name: ep.name, port: ep.port, transport: ep.transport,
      routingMode: ep.routingMode, tlsEnabled: ep.tlsEnabled,
      certResolver: ep.certResolver || '', proxyProtocol: ep.proxyProtocol,
      forwardedHeaders: ep.forwardedHeaders, description: ep.description || '',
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
      updateEntryPointMutation.mutate({ instanceId: selectedInstance.id, epId: editingEntryPoint.id, data });
    } else {
      createEntryPointMutation.mutate({ instanceId: selectedInstance.id, data });
    }
  };

  const loadConfigPreview = async (instance) => {
    setSelectedInstance(instance);
    setConfigLoading(true);
    setShowConfigPreview(true);
    try {
      const res = await traefikApi.getConfigPreview(instance.id);
      setConfigPreview(res.data);
    } catch {
      toast.error('Failed to load config');
      setConfigPreview(null);
    } finally {
      setConfigLoading(false);
    }
  };

  // WAF Exclusions functions
  const openExclusionsModal = async (instance) => {
    setExclusionsInstance(instance);
    setShowExclusionsModal(true);
    try {
      const [exclusionsRes, presetsRes] = await Promise.all([
        traefikApi.getWafExclusions(instance.id),
        traefikApi.getWafExclusionPresets()
      ]);
      setExclusions(exclusionsRes.data.exclusions || []);
      setExclusionPresets(presetsRes.data || []);
    } catch (err) {
      toast.error('Failed to load exclusions');
      setExclusions([]);
    }
  };

  const addExclusion = () => {
    if (!newExclusion.path || !newExclusion.ruleIds) {
      toast.error('Path and rule IDs are required');
      return;
    }
    const ruleIds = newExclusion.ruleIds.split(',').map(id => parseInt(id.trim())).filter(id => !isNaN(id));
    if (ruleIds.length === 0) {
      toast.error('Invalid rule IDs');
      return;
    }
    setExclusions([...exclusions, {
      path: newExclusion.path,
      ruleIds,
      description: newExclusion.description || `Custom exclusion for ${newExclusion.path}`
    }]);
    setNewExclusion({ path: '', ruleIds: '', description: '' });
  };

  const removeExclusion = (index) => {
    setExclusions(exclusions.filter((_, i) => i !== index));
  };

  const applyPreset = (preset) => {
    const exists = exclusions.some(e => e.path === preset.exclusion.path);
    if (exists) {
      toast.error('This path already has an exclusion');
      return;
    }
    setExclusions([...exclusions, preset.exclusion]);
    toast.success(`Added ${preset.name} preset`);
  };

  const saveExclusions = () => {
    updateExclusionsMutation.mutate({ id: exclusionsInstance.id, exclusions });
  };

  const getRoutingModeLabel = (mode) => {
    const labels = { HTTP: 'HTTP', HTTPS: 'HTTPS', TCP_PASSTHROUGH: 'TCP', UDP_PASSTHROUGH: 'UDP' };
    return labels[mode] || mode;
  };

  const getTransportColor = (transport) =>
    transport === 'UDP' ? 'bg-orange-500/20 text-orange-300' : 'bg-blue-500/20 text-blue-300';

  const getRoutingColor = (mode) => {
    const colors = {
      HTTP: 'bg-green-500/20 text-green-300',
      HTTPS: 'bg-emerald-500/20 text-emerald-300',
      TCP_PASSTHROUGH: 'bg-purple-500/20 text-purple-300',
      UDP_PASSTHROUGH: 'bg-amber-500/20 text-amber-300',
    };
    return colors[mode] || 'bg-gray-500/20 text-gray-300';
  };

  const isAnyLoading = deployMutation.isPending || startMutation.isPending || stopMutation.isPending ||
    generateConfigMutation.isPending || updateContainerMutation.isPending;

  return (
    <div className="p-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white">Containers</h1>
          <p className="text-gray-400 mt-1">Manage Traefik instances and WAF containers</p>
        </div>
        <button
          onClick={() => { resetForm(); setShowModal(true); }}
          className="flex items-center gap-2 px-4 py-2.5 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white font-medium"
        >
          <PlusIcon className="h-5 w-5" />
          New Instance
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-6">
        <button
          onClick={() => setActiveTab('traefik')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg font-medium transition-colors ${
            activeTab === 'traefik'
              ? 'bg-primary-600 text-white'
              : 'bg-gray-800 text-gray-400 hover:text-white hover:bg-gray-700'
          }`}
        >
          <ServerStackIcon className="h-5 w-5" />
          Traefik ({instances?.length || 0})
        </button>
        <button
          onClick={() => setActiveTab('waf')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg font-medium transition-colors ${
            activeTab === 'waf'
              ? 'bg-amber-600 text-white'
              : 'bg-gray-800 text-gray-400 hover:text-white hover:bg-gray-700'
          }`}
        >
          <ShieldCheckIcon className="h-5 w-5" />
          WAF ({wafContainers.length})
        </button>
        <button
          onClick={() => setActiveTab('updates')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg font-medium transition-colors ${
            activeTab === 'updates'
              ? 'bg-emerald-600 text-white'
              : 'bg-gray-800 text-gray-400 hover:text-white hover:bg-gray-700'
          }`}
        >
          <ArrowDownTrayIcon className="h-5 w-5" />
          Updates
          {updateStatus?.pendingUpdates > 0 && (
            <span className="px-1.5 py-0.5 text-xs bg-emerald-500/30 rounded-full">
              {updateStatus.pendingUpdates}
            </span>
          )}
        </button>
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
        </div>
      ) : activeTab === 'traefik' ? (
        instances?.length > 0 ? (
          <div className="space-y-4">
            {instances.map((instance) => (
              <div
                key={instance.id}
                className={`bg-gray-800 rounded-xl border transition-colors ${
                  instance.status === 'RUNNING' ? 'border-green-500/30' : 'border-gray-700'
                }`}
              >
                {/* Card Header */}
                <div className="p-5 border-b border-gray-700/50">
                  <div className="flex items-start justify-between">
                    <div className="flex items-start gap-4">
                      {/* Icon */}
                      <div className={`p-3 rounded-xl ${
                        instance.role === 'MASTER' ? 'bg-purple-500/20' : 'bg-blue-500/20'
                      }`}>
                        <ServerStackIcon className={`h-7 w-7 ${
                          instance.role === 'MASTER' ? 'text-purple-400' : 'text-blue-400'
                        }`} />
                      </div>

                      {/* Info */}
                      <div>
                        <div className="flex items-center gap-3 mb-1">
                          <h3 className="text-lg font-semibold text-white">{instance.name}</h3>
                          <RoleBadge role={instance.role} />
                          <StatusBadge status={instance.status} />
                        </div>
                        {instance.description && (
                          <p className="text-gray-400 text-sm">{instance.description}</p>
                        )}
                      </div>
                    </div>

                    {/* Main Actions */}
                    <div className="flex items-center gap-2">
                      {/* Start/Stop Button */}
                      {instance.status === 'RUNNING' ? (
                        <button
                          onClick={() => stopMutation.mutate(instance.id)}
                          disabled={stopMutation.isPending}
                          className="flex items-center gap-2 px-3 py-2 bg-red-500/20 text-red-400 rounded-lg hover:bg-red-500/30 transition-colors disabled:opacity-50"
                        >
                          <StopIcon className={`h-4 w-4 ${stopMutation.isPending ? 'animate-pulse' : ''}`} />
                          <span className="text-sm font-medium">Stop</span>
                        </button>
                      ) : instance.status === 'STOPPED' ? (
                        <button
                          onClick={() => startMutation.mutate(instance.id)}
                          disabled={startMutation.isPending}
                          className="flex items-center gap-2 px-3 py-2 bg-green-500/20 text-green-400 rounded-lg hover:bg-green-500/30 transition-colors disabled:opacity-50"
                        >
                          <PlayIcon className={`h-4 w-4 ${startMutation.isPending ? 'animate-pulse' : ''}`} />
                          <span className="text-sm font-medium">Start</span>
                        </button>
                      ) : (
                        <button
                          onClick={() => deployMutation.mutate(instance.id)}
                          disabled={deployMutation.isPending}
                          className="flex items-center gap-2 px-3 py-2 bg-purple-500/20 text-purple-400 rounded-lg hover:bg-purple-500/30 transition-colors disabled:opacity-50"
                        >
                          <CogIcon className={`h-4 w-4 ${deployMutation.isPending ? 'animate-spin' : ''}`} />
                          <span className="text-sm font-medium">Deploy</span>
                        </button>
                      )}

                      {/* Deploy button for running instances */}
                      {instance.status !== 'PENDING' && (
                        <button
                          onClick={() => deployMutation.mutate(instance.id)}
                          disabled={deployMutation.isPending}
                          className="flex items-center gap-2 px-3 py-2 bg-gray-700 text-gray-300 rounded-lg hover:bg-gray-600 transition-colors disabled:opacity-50"
                          title="Redeploy with latest config"
                        >
                          <ArrowPathIcon className={`h-4 w-4 ${deployMutation.isPending ? 'animate-spin' : ''}`} />
                          <span className="text-sm font-medium">Redeploy</span>
                        </button>
                      )}

                      {/* More Actions */}
                      <ActionMenu
                        instance={instance}
                        onAction={(action) => handleAction(instance, action)}
                        isLoading={isAnyLoading}
                      />
                    </div>
                  </div>
                </div>

                {/* Card Body - Info Grid */}
                <div className="p-5">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {/* Ports (Master only) */}
                    {instance.role === 'MASTER' && (
                      <div className="bg-gray-900/50 rounded-lg p-3">
                        <div className="text-xs text-gray-500 mb-1">Ports</div>
                        <div className="text-sm text-gray-300 font-mono">
                          HTTP: {instance.httpPort} | HTTPS: {instance.httpsPort}
                          {instance.dashboardPort && ` | Dashboard: ${instance.dashboardPort}`}
                        </div>
                      </div>
                    )}

                    {/* Domains */}
                    <div className="bg-gray-900/50 rounded-lg p-3">
                      <div className="text-xs text-gray-500 mb-1">Domains</div>
                      <div className="text-sm text-gray-300">{instance.domains?.length || 0} assigned</div>
                    </div>

                    {/* Docker */}
                    {instance.dockerEnabled && (
                      <div className="bg-gray-900/50 rounded-lg p-3">
                        <div className="text-xs text-gray-500 mb-1">Docker Provider</div>
                        <div className="text-sm text-blue-300">{instance.dockerNetwork || 'default'}</div>
                      </div>
                    )}

                    {/* WAF Status (Dispatcher only) */}
                    {instance.role === 'DISPATCHER' && instance.wafEnabled && (
                      <div className="bg-gray-900/50 rounded-lg p-3">
                        <div className="text-xs text-gray-500 mb-1">WAF</div>
                        <div className="flex items-center gap-2">
                          {instance.wafContainerName ? (
                            <>
                              <span className="text-sm text-green-400">Active</span>
                              <span className={`text-xs px-1.5 py-0.5 rounded ${getWafModeColor(instance.wafMode)}`}>
                                {instance.wafMode}
                              </span>
                              <button
                                onClick={() => {
                                  if (confirm('Remove WAF container?')) {
                                    undeployWafMutation.mutate(instance.id);
                                  }
                                }}
                                disabled={undeployWafMutation.isPending}
                                className="ml-auto text-xs text-red-400 hover:text-red-300"
                              >
                                Remove
                              </button>
                            </>
                          ) : (
                            <>
                              <span className="text-sm text-amber-400">Not deployed</span>
                              <button
                                onClick={() => deployWafMutation.mutate(instance.id)}
                                disabled={deployWafMutation.isPending}
                                className="ml-auto text-xs text-amber-400 hover:text-amber-300"
                              >
                                {deployWafMutation.isPending ? 'Deploying...' : 'Deploy WAF'}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Container Name */}
                    <div className="bg-gray-900/50 rounded-lg p-3">
                      <div className="text-xs text-gray-500 mb-1">Container</div>
                      <div className="text-sm text-gray-300 font-mono truncate">{instance.containerName}</div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-16 bg-gray-800 rounded-xl border border-gray-700">
            <ServerStackIcon className="h-16 w-16 text-gray-600 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-white mb-2">No Traefik instances</h3>
            <p className="text-gray-400 mb-6">Get started by creating your first instance</p>
            <button
              onClick={() => setShowModal(true)}
              className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 text-white"
            >
              Create Instance
            </button>
          </div>
        )
      ) : activeTab === 'waf' ? (
        /* WAF Tab */
        <div className="space-y-6">
          {/* WAF Info Banner */}
          <div className="bg-gradient-to-r from-amber-500/10 to-orange-500/10 border border-amber-500/30 rounded-xl p-5">
            <div className="flex items-start gap-4">
              <div className="p-3 rounded-xl bg-amber-500/20">
                <ShieldCheckIcon className="h-8 w-8 text-amber-400" />
              </div>
              <div className="flex-1">
                <h3 className="text-lg font-semibold text-white mb-1">Web Application Firewall</h3>
                <p className="text-gray-400 text-sm mb-3">
                  NGINX + ModSecurity v3 + OWASP Core Rule Set protects your applications against common attacks (XSS, SQL injection, etc.)
                </p>
                <div className="flex flex-wrap gap-3 text-xs">
                  <div className="flex items-center gap-1.5 bg-gray-800/50 px-3 py-1.5 rounded-lg">
                    <span className="w-2 h-2 rounded-full bg-green-400"></span>
                    <span className="text-gray-300">{wafContainers.length} active</span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-gray-800/50 px-3 py-1.5 rounded-lg">
                    <span className="text-gray-500">Architecture:</span>
                    <span className="text-gray-300">Master → WAF → Dispatcher → Service</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {wafContainers.length > 0 ? (
            <div className="space-y-4">
              {wafContainers.map((instance) => (
                <div key={`waf-${instance.id}`} className="bg-gray-800 rounded-xl border border-gray-700 overflow-hidden">
                  {/* Header */}
                  <div className="p-5 border-b border-gray-700/50">
                    <div className="flex items-start justify-between">
                      <div className="flex items-start gap-4">
                        <div className="p-3 rounded-xl bg-amber-500/20">
                          <ShieldCheckIcon className="h-7 w-7 text-amber-400" />
                        </div>
                        <div>
                          <div className="flex items-center gap-3 mb-1">
                            <h3 className="text-lg font-semibold text-white">{instance.wafContainerName}</h3>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-green-500/20 text-green-400">
                              <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse"></span>
                              Running
                            </span>
                          </div>
                          <p className="text-sm text-gray-400">
                            Protecting dispatcher: <span className="text-white font-medium">{instance.name}</span>
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => openExclusionsModal(instance)}
                          className="flex items-center gap-2 px-3 py-2 bg-amber-500/20 text-amber-400 rounded-lg hover:bg-amber-500/30 transition-colors"
                        >
                          <ShieldExclamationIcon className="h-4 w-4" />
                          <span className="text-sm font-medium">Exclusions</span>
                          {instance.wafExclusions?.length > 0 && (
                            <span className="text-xs bg-amber-500/30 px-1.5 py-0.5 rounded">
                              {instance.wafExclusions.length}
                            </span>
                          )}
                        </button>
                        <button
                          onClick={() => {
                            if (confirm('Remove this WAF container?\n\nTraffic will go directly to the dispatcher without filtering.')) {
                              undeployWafMutation.mutate(instance.id);
                            }
                          }}
                          disabled={undeployWafMutation.isPending}
                          className="flex items-center gap-2 px-3 py-2 bg-red-500/20 text-red-400 rounded-lg hover:bg-red-500/30 transition-colors disabled:opacity-50"
                        >
                          <TrashIcon className="h-4 w-4" />
                          <span className="text-sm font-medium">Remove</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Config Grid */}
                  <div className="p-5">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      {/* Mode */}
                      <div className="bg-gray-900/50 rounded-lg p-3">
                        <div className="text-xs text-gray-500 mb-1">Mode</div>
                        <div className="flex items-center gap-2">
                          <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-sm font-medium ${getWafModeColor(instance.wafMode)}`}>
                            {instance.wafMode === 'BLOCK' ? (
                              <>
                                <XCircleIcon className="h-3.5 w-3.5" />
                                Block
                              </>
                            ) : (
                              <>
                                <DocumentTextIcon className="h-3.5 w-3.5" />
                                Detect
                              </>
                            )}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 mt-1">
                          {instance.wafMode === 'BLOCK' ? 'Malicious requests are blocked' : 'Attacks logged but allowed'}
                        </p>
                      </div>

                      {/* Paranoia Level */}
                      <div className="bg-gray-900/50 rounded-lg p-3">
                        <div className="text-xs text-gray-500 mb-1">Paranoia Level</div>
                        <div className="flex items-center gap-2">
                          <span className={`text-sm font-medium ${
                            instance.wafLevel === 'LOW' ? 'text-green-400' :
                            instance.wafLevel === 'MEDIUM' ? 'text-blue-400' :
                            instance.wafLevel === 'HIGH' ? 'text-orange-400' :
                            'text-red-400'
                          }`}>
                            {instance.wafLevel === 'LOW' && 'Level 1 - Low'}
                            {instance.wafLevel === 'MEDIUM' && 'Level 2 - Medium'}
                            {instance.wafLevel === 'HIGH' && 'Level 3 - High'}
                            {instance.wafLevel === 'PARANOID' && 'Level 4 - Paranoid'}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 mt-1">
                          {instance.wafLevel === 'LOW' && 'Minimal false positives'}
                          {instance.wafLevel === 'MEDIUM' && 'Balanced protection'}
                          {instance.wafLevel === 'HIGH' && 'Aggressive filtering'}
                          {instance.wafLevel === 'PARANOID' && 'Maximum security'}
                        </p>
                      </div>

                      {/* Network */}
                      <div className="bg-gray-900/50 rounded-lg p-3">
                        <div className="text-xs text-gray-500 mb-1">Network</div>
                        <div className="text-sm text-gray-300 font-mono">
                          {instance.dockerNetwork || 'traefik_network'}
                        </div>
                        <p className="text-xs text-gray-500 mt-1">Docker network</p>
                      </div>

                      {/* Backend */}
                      <div className="bg-gray-900/50 rounded-lg p-3">
                        <div className="text-xs text-gray-500 mb-1">Backend</div>
                        <div className="text-sm text-gray-300 font-mono truncate">
                          {instance.containerName}:80
                        </div>
                        <p className="text-xs text-gray-500 mt-1">Proxied to dispatcher</p>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-16 bg-gray-800 rounded-xl border border-gray-700">
              <ShieldCheckIcon className="h-16 w-16 text-gray-600 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-white mb-2">No WAF containers deployed</h3>
              <p className="text-gray-400 max-w-md mx-auto mb-6">
                To deploy a WAF container, edit a Dispatcher instance and enable the WAF option, then deploy the WAF using the card actions.
              </p>
              <div className="flex justify-center gap-3">
                <button
                  onClick={() => setActiveTab('traefik')}
                  className="px-4 py-2 bg-gray-700 rounded-lg hover:bg-gray-600 text-white"
                >
                  View Dispatchers
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Updates Tab */
        <div className="space-y-6">
          {/* Status Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
              <div className="flex items-center gap-2 mb-2">
                <ArrowsRightLeftIcon className="h-5 w-5 text-primary-400" />
                <span className="text-sm text-gray-400">Auto-Update</span>
              </div>
              <div className="text-2xl font-bold text-white">
                {updateStatus?.config?.enabled ? 'Enabled' : 'Disabled'}
              </div>
              <p className="text-xs text-gray-500 mt-1">
                {updateStatus?.config?.autoUpdate ? 'Auto-apply enabled' : 'Manual apply only'}
              </p>
            </div>
            <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
              <div className="flex items-center gap-2 mb-2">
                <ClockIcon className="h-5 w-5 text-blue-400" />
                <span className="text-sm text-gray-400">Schedule</span>
              </div>
              <div className="text-lg font-mono text-white">
                {updateStatus?.config?.checkSchedule || 'Not set'}
              </div>
              <p className="text-xs text-gray-500 mt-1">
                Last check: {updateStatus?.config?.lastCheckAt ? new Date(updateStatus.config.lastCheckAt).toLocaleString() : 'Never'}
              </p>
            </div>
            <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
              <div className="flex items-center gap-2 mb-2">
                <ExclamationTriangleIcon className="h-5 w-5 text-amber-400" />
                <span className="text-sm text-gray-400">Pending Updates</span>
              </div>
              <div className="text-2xl font-bold text-amber-400">
                {updateStatus?.pendingUpdates || 0}
              </div>
              <p className="text-xs text-gray-500 mt-1">
                {updateStatus?.instances?.total || 0} instances monitored
              </p>
            </div>
            <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
              <div className="flex items-center gap-2 mb-2">
                <CheckCircleIcon className="h-5 w-5 text-green-400" />
                <span className="text-sm text-gray-400">Last Update</span>
              </div>
              <div className="text-sm text-white">
                {updateStatus?.config?.lastUpdateAt ? new Date(updateStatus.config.lastUpdateAt).toLocaleString() : 'Never'}
              </div>
              <p className="text-xs text-gray-500 mt-1">
                {updateStatus?.instances?.running || 0} running instances
              </p>
            </div>
          </div>

          {/* Pending Updates Section */}
          {updateStatus?.pendingInstances?.length > 0 && (
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4">
              <h3 className="text-lg font-semibold text-amber-400 mb-3 flex items-center gap-2">
                <ExclamationTriangleIcon className="h-5 w-5" />
                Pending Updates Available
              </h3>
              <div className="space-y-2">
                {updateStatus.pendingInstances.map((pending) => (
                  <div key={pending.instanceId} className="flex items-center justify-between bg-gray-800/50 rounded-lg p-3">
                    <div>
                      <span className="text-white font-medium">{pending.instanceName}</span>
                      <span className="text-gray-500 text-sm ml-2">
                        Checked: {new Date(pending.checkedAt).toLocaleString()}
                      </span>
                    </div>
                    <button
                      onClick={() => {
                        if (confirm(`Update ${pending.instanceName} to the latest version?`)) {
                          containerUpdatesApi.updateInstance(pending.instanceId)
                            .then(() => {
                              toast.success(`${pending.instanceName} updated successfully`);
                              queryClient.invalidateQueries(['container-update-status']);
                              queryClient.invalidateQueries(['container-update-logs']);
                              queryClient.invalidateQueries(['traefik-instances']);
                            })
                            .catch((err) => toast.error(err.response?.data?.error || 'Update failed'));
                        }
                      }}
                      className="px-3 py-1.5 bg-amber-500/20 text-amber-400 rounded-lg hover:bg-amber-500/30 text-sm font-medium"
                    >
                      Apply Update
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Update Logs Table */}
          <div className="bg-gray-800 rounded-xl border border-gray-700">
            <div className="p-4 border-b border-gray-700 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <DocumentTextIcon className="h-5 w-5 text-gray-400" />
                Update History
              </h3>
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500">Auto-refresh every 10s</span>
                <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse"></div>
              </div>
            </div>

            {updateLogs?.logs?.length > 0 ? (
              <div className="divide-y divide-gray-700">
                {updateLogs.logs.map((log) => (
                  <div key={log.id} className="p-4 hover:bg-gray-700/30 transition-colors">
                    <div className="flex items-start justify-between">
                      <div className="flex items-start gap-3">
                        {log.success === true ? (
                          <CheckCircleIcon className="h-5 w-5 text-green-400 mt-0.5 flex-shrink-0" />
                        ) : log.success === false ? (
                          <XCircleIcon className="h-5 w-5 text-red-400 mt-0.5 flex-shrink-0" />
                        ) : log.updateAvailable ? (
                          <ExclamationTriangleIcon className="h-5 w-5 text-amber-400 mt-0.5 flex-shrink-0" />
                        ) : (
                          <InformationCircleIcon className="h-5 w-5 text-blue-400 mt-0.5 flex-shrink-0" />
                        )}
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-white font-medium">{log.instanceName}</span>
                            {log.updateAvailable && !log.updateApplied && (
                              <span className="px-2 py-0.5 text-xs bg-amber-500/20 text-amber-400 rounded">
                                Update Available
                              </span>
                            )}
                            {log.updateApplied && log.success && (
                              <span className="px-2 py-0.5 text-xs bg-green-500/20 text-green-400 rounded">
                                Applied
                              </span>
                            )}
                            {log.updateApplied && log.success === false && (
                              <span className="px-2 py-0.5 text-xs bg-red-500/20 text-red-400 rounded">
                                Failed
                              </span>
                            )}
                          </div>
                          <div className="text-sm text-gray-400 mt-1">
                            Image: <span className="font-mono text-gray-300">{log.currentImage}</span>
                          </div>
                          {log.currentDigest && (
                            <div className="text-xs text-gray-500 mt-1 font-mono truncate max-w-md">
                              Local: {log.currentDigest?.substring(0, 20)}...
                            </div>
                          )}
                          {log.newDigest && log.updateAvailable && (
                            <div className="text-xs text-amber-400/70 mt-0.5 font-mono truncate max-w-md">
                              Remote: {log.newDigest?.substring(0, 20)}...
                            </div>
                          )}
                          {log.error && (
                            <div className="text-sm text-red-400 mt-1">{log.error}</div>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-gray-500">
                          {new Date(log.checkedAt).toLocaleDateString()}
                        </div>
                        <div className="text-xs text-gray-500">
                          {new Date(log.checkedAt).toLocaleTimeString()}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-8 text-center">
                <DocumentTextIcon className="h-12 w-12 text-gray-600 mx-auto mb-3" />
                <p className="text-gray-400">No update logs yet</p>
                <p className="text-sm text-gray-500 mt-1">
                  Enable automatic updates in Settings to start monitoring
                </p>
              </div>
            )}

            {updateLogs?.total > updateLogs?.logs?.length && (
              <div className="p-3 border-t border-gray-700 text-center">
                <span className="text-sm text-gray-500">
                  Showing {updateLogs.logs.length} of {updateLogs.total} logs
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-800 rounded-xl w-full max-w-lg border border-gray-700 max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-700">
              <h2 className="text-xl font-semibold text-white">
                {editingInstance ? 'Edit Instance' : 'New Traefik Instance'}
              </h2>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-1">Name</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                  required
                />
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Description</label>
                <input
                  type="text"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                />
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Role</label>
                <select
                  value={formData.role}
                  onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                >
                  <option value="MASTER">Master (Public entrypoint)</option>
                  <option value="DISPATCHER">Dispatcher (Internal)</option>
                </select>
              </div>

              {formData.role === 'DISPATCHER' && masterInstances.length > 0 && (
                <div>
                  <label className="block text-sm text-gray-400 mb-1">Parent Instance</label>
                  <select
                    value={formData.parentId}
                    onChange={(e) => setFormData({ ...formData, parentId: e.target.value })}
                    className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                  >
                    <option value="">None</option>
                    {masterInstances.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {formData.role === 'MASTER' && (
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">HTTP</label>
                    <input
                      type="number"
                      value={formData.httpPort}
                      onChange={(e) => setFormData({ ...formData, httpPort: e.target.value })}
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">HTTPS</label>
                    <input
                      type="number"
                      value={formData.httpsPort}
                      onChange={(e) => setFormData({ ...formData, httpsPort: e.target.value })}
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">Dashboard</label>
                    <input
                      type="number"
                      value={formData.dashboardPort}
                      onChange={(e) => setFormData({ ...formData, dashboardPort: e.target.value })}
                      placeholder="Optional"
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    />
                  </div>
                </div>
              )}

              {/* Docker Provider */}
              <div className="border-t border-gray-700 pt-4">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h4 className="text-sm font-medium text-gray-300">Docker Provider</h4>
                    <p className="text-xs text-gray-500">Auto-discover containers via labels</p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.dockerEnabled}
                      onChange={(e) => setFormData({ ...formData, dockerEnabled: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-gray-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary-600" />
                  </label>
                </div>
                {formData.dockerEnabled && (
                  <input
                    type="text"
                    value={formData.dockerNetwork}
                    onChange={(e) => setFormData({ ...formData, dockerNetwork: e.target.value })}
                    placeholder="Docker network name"
                    className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                  />
                )}
              </div>

              {/* WAF (Dispatcher only) */}
              {formData.role === 'DISPATCHER' && (
                <div className="border-t border-gray-700 pt-4">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h4 className="text-sm font-medium text-gray-300">WAF Protection</h4>
                      <p className="text-xs text-gray-500">NGINX + ModSecurity + OWASP CRS</p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.wafEnabled}
                        onChange={(e) => setFormData({ ...formData, wafEnabled: e.target.checked })}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600" />
                    </label>
                  </div>
                  {formData.wafEnabled && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">Mode</label>
                        <select
                          value={formData.wafMode}
                          onChange={(e) => setFormData({ ...formData, wafMode: e.target.value })}
                          className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm"
                        >
                          <option value="BLOCK">Block attacks</option>
                          <option value="DETECT">Detect only</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">Level</label>
                        <select
                          value={formData.wafLevel}
                          onChange={(e) => setFormData({ ...formData, wafLevel: e.target.value })}
                          className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm"
                        >
                          <option value="LOW">Low (PL1)</option>
                          <option value="MEDIUM">Medium (PL2)</option>
                          <option value="HIGH">High (PL3)</option>
                          <option value="PARANOID">Paranoid (PL4)</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => { setShowModal(false); resetForm(); }}
                  className="px-4 py-2 text-gray-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 text-white"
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
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-800 rounded-xl w-full max-w-3xl border border-gray-700 max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-700 flex items-center justify-between">
              <h2 className="text-xl font-semibold text-white">Entry Points - {selectedInstance.name}</h2>
              <button
                onClick={() => { setShowEntryPointsModal(false); setSelectedInstance(null); setShowEntryPointForm(false); resetEpForm(); }}
                className="p-1 text-gray-400 hover:text-white"
              >
                <XMarkIcon className="h-6 w-6" />
              </button>
            </div>

            <div className="p-6">
              {!showEntryPointForm ? (
                selectedInstance.role === 'DISPATCHER' && selectedInstance.parentId ? (
                  <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-6 text-center">
                    <p className="text-blue-400 mb-2">Internal Dispatcher</p>
                    <p className="text-gray-400 text-sm">Entry points are managed by the Master instance</p>
                  </div>
                ) : (
                  <>
                    <div className="flex gap-2 mb-4">
                      <button
                        onClick={() => setShowEntryPointForm(true)}
                        className="flex items-center gap-2 px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 text-white"
                      >
                        <PlusIcon className="h-4 w-4" />
                        Add Entry Point
                      </button>
                      <button
                        onClick={() => createDefaultEpMutation.mutate(selectedInstance.id)}
                        className="px-4 py-2 bg-gray-700 rounded-lg hover:bg-gray-600 text-white"
                      >
                        Create Defaults
                      </button>
                    </div>

                    {entryPoints.length === 0 ? (
                      <div className="text-center py-8 text-gray-400">
                        <BoltIcon className="h-10 w-10 mx-auto mb-2 opacity-50" />
                        <p>No entry points configured</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {entryPoints.map((ep) => (
                          <div key={ep.id} className="flex items-center justify-between p-4 bg-gray-700/50 rounded-lg">
                            <div className="flex items-center gap-3">
                              <span className="font-medium text-white">{ep.name}</span>
                              <span className="text-gray-400 font-mono">:{ep.port}</span>
                              <span className={`text-xs px-2 py-0.5 rounded ${getTransportColor(ep.transport)}`}>
                                {ep.transport}
                              </span>
                              <span className={`text-xs px-2 py-0.5 rounded ${getRoutingColor(ep.routingMode)}`}>
                                {getRoutingModeLabel(ep.routingMode)}
                              </span>
                              {ep.tlsEnabled && (
                                <span className="text-xs px-2 py-0.5 rounded bg-green-500/20 text-green-300">TLS</span>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <button onClick={() => handleEditEntryPoint(ep)} className="p-1 text-gray-400 hover:text-white">
                                <PencilIcon className="h-4 w-4" />
                              </button>
                              <button
                                onClick={() => {
                                  if (confirm('Delete?')) {
                                    deleteEntryPointMutation.mutate({ instanceId: selectedInstance.id, epId: ep.id });
                                  }
                                }}
                                className="p-1 text-red-400 hover:text-red-300"
                              >
                                <TrashIcon className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )
              ) : (
                <form onSubmit={handleEpSubmit} className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm text-gray-400 mb-1">Name</label>
                      <input
                        type="text"
                        value={epFormData.name}
                        onChange={(e) => setEpFormData({ ...epFormData, name: e.target.value })}
                        placeholder="web, websecure"
                        className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-sm text-gray-400 mb-1">Port</label>
                      <input
                        type="number"
                        value={epFormData.port}
                        onChange={(e) => setEpFormData({ ...epFormData, port: e.target.value })}
                        className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white"
                        required
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm text-gray-400 mb-1">Transport</label>
                      <select
                        value={epFormData.transport}
                        onChange={(e) => setEpFormData({ ...epFormData, transport: e.target.value })}
                        className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white"
                      >
                        <option value="TCP">TCP</option>
                        <option value="UDP">UDP</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm text-gray-400 mb-1">Routing</label>
                      <select
                        value={epFormData.routingMode}
                        onChange={(e) => setEpFormData({ ...epFormData, routingMode: e.target.value })}
                        className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white"
                      >
                        <option value="HTTP">HTTP</option>
                        <option value="HTTPS">HTTPS</option>
                        <option value="TCP_PASSTHROUGH">TCP Passthrough</option>
                        <option value="UDP_PASSTHROUGH">UDP Passthrough</option>
                      </select>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={epFormData.tlsEnabled}
                        onChange={(e) => setEpFormData({ ...epFormData, tlsEnabled: e.target.checked })}
                        className="rounded bg-gray-700 border-gray-600"
                      />
                      <span className="text-sm text-gray-300">TLS</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={epFormData.proxyProtocol}
                        onChange={(e) => setEpFormData({ ...epFormData, proxyProtocol: e.target.checked })}
                        className="rounded bg-gray-700 border-gray-600"
                      />
                      <span className="text-sm text-gray-300">Proxy Protocol</span>
                    </label>
                  </div>
                  <div className="flex justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => { setShowEntryPointForm(false); resetEpForm(); }}
                      className="px-4 py-2 text-gray-400 hover:text-white"
                    >
                      Cancel
                    </button>
                    <button type="submit" className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 text-white">
                      {editingEntryPoint ? 'Update' : 'Create'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Config Preview Modal */}
      {showConfigPreview && selectedInstance && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-800 rounded-xl w-full max-w-4xl border border-gray-700 max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-700 flex items-center justify-between">
              <h2 className="text-xl font-semibold text-white">Config - {selectedInstance.name}</h2>
              <button
                onClick={() => { setShowConfigPreview(false); setSelectedInstance(null); setConfigPreview(null); }}
                className="p-1 text-gray-400 hover:text-white"
              >
                <XMarkIcon className="h-6 w-6" />
              </button>
            </div>
            <div className="p-6">
              {configLoading ? (
                <div className="flex justify-center py-12">
                  <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
                </div>
              ) : configPreview ? (
                <div className="space-y-6">
                  <div>
                    <h3 className="text-sm font-medium text-gray-400 mb-2">traefik.yml</h3>
                    <pre className="bg-gray-900 rounded-lg p-4 overflow-x-auto text-sm text-gray-300 font-mono">
                      {configPreview.staticConfig}
                    </pre>
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-gray-400 mb-2">dynamic.yml</h3>
                    <pre className="bg-gray-900 rounded-lg p-4 overflow-x-auto text-sm text-gray-300 font-mono">
                      {configPreview.dynamicConfig}
                    </pre>
                  </div>
                </div>
              ) : (
                <p className="text-center text-gray-400">Failed to load config</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* WAF Exclusions Modal */}
      {showExclusionsModal && exclusionsInstance && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-800 rounded-xl w-full max-w-3xl border border-gray-700 max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-700 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-semibold text-white flex items-center gap-2">
                  <ShieldExclamationIcon className="h-6 w-6 text-amber-400" />
                  WAF Exclusions
                </h2>
                <p className="text-sm text-gray-400 mt-1">
                  {exclusionsInstance.wafContainerName} - {exclusionsInstance.name}
                </p>
              </div>
              <button
                onClick={() => { setShowExclusionsModal(false); setExclusionsInstance(null); }}
                className="p-1 text-gray-400 hover:text-white"
              >
                <XMarkIcon className="h-6 w-6" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Info banner */}
              <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4">
                <div className="flex items-start gap-3">
                  <ExclamationTriangleIcon className="h-5 w-5 text-blue-400 flex-shrink-0 mt-0.5" />
                  <div className="text-sm text-gray-300">
                    <p>
                      Rule exclusions allow specific ModSecurity rules to be bypassed for certain URL paths.
                      Use this to fix false positives (like OAuth callbacks) without disabling protection entirely.
                    </p>
                    <p className="mt-2 text-gray-400">
                      Changes require WAF redeployment to take effect.
                    </p>
                  </div>
                </div>
              </div>

              {/* Presets */}
              {exclusionPresets.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium text-gray-400 mb-3">Quick Add Presets</h3>
                  <div className="flex flex-wrap gap-2">
                    {exclusionPresets.map((preset) => (
                      <button
                        key={preset.id}
                        onClick={() => applyPreset(preset)}
                        className="flex items-center gap-2 px-3 py-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors text-sm"
                        title={preset.description}
                      >
                        <PlusIcon className="h-4 w-4 text-gray-400" />
                        <span className="text-white">{preset.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Current Exclusions */}
              <div>
                <h3 className="text-sm font-medium text-gray-400 mb-3">
                  Active Exclusions ({exclusions.length})
                </h3>
                {exclusions.length === 0 ? (
                  <div className="text-center py-8 bg-gray-900/50 rounded-lg">
                    <ShieldCheckIcon className="h-10 w-10 text-gray-600 mx-auto mb-2" />
                    <p className="text-gray-400">No exclusions configured</p>
                    <p className="text-gray-500 text-sm mt-1">All OWASP CRS rules are active</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {exclusions.map((exclusion, index) => (
                      <div key={index} className="flex items-start justify-between p-4 bg-gray-900/50 rounded-lg">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-white font-mono text-sm">{exclusion.path}</span>
                          </div>
                          <p className="text-gray-400 text-xs mb-2">{exclusion.description}</p>
                          <div className="flex flex-wrap gap-1">
                            {exclusion.ruleIds.map((ruleId) => (
                              <span
                                key={ruleId}
                                className="text-xs px-2 py-0.5 bg-red-500/20 text-red-300 rounded font-mono"
                              >
                                {ruleId}
                              </span>
                            ))}
                          </div>
                        </div>
                        <button
                          onClick={() => removeExclusion(index)}
                          className="p-1 text-red-400 hover:text-red-300 ml-4"
                          title="Remove exclusion"
                        >
                          <TrashIcon className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Add Custom Exclusion */}
              <div className="border-t border-gray-700 pt-6">
                <h3 className="text-sm font-medium text-gray-400 mb-3">Add Custom Exclusion</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">URL Path</label>
                    <input
                      type="text"
                      value={newExclusion.path}
                      onChange={(e) => setNewExclusion({ ...newExclusion, path: e.target.value })}
                      placeholder="/oauth/, /api/webhook"
                      className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Rule IDs (comma-separated)</label>
                    <input
                      type="text"
                      value={newExclusion.ruleIds}
                      onChange={(e) => setNewExclusion({ ...newExclusion, ruleIds: e.target.value })}
                      placeholder="930120, 931130, 942200"
                      className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Description</label>
                    <input
                      type="text"
                      value={newExclusion.description}
                      onChange={(e) => setNewExclusion({ ...newExclusion, description: e.target.value })}
                      placeholder="OAuth callback"
                      className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm"
                    />
                  </div>
                </div>
                <button
                  onClick={addExclusion}
                  className="mt-3 flex items-center gap-2 px-4 py-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors text-white text-sm"
                >
                  <PlusIcon className="h-4 w-4" />
                  Add Exclusion
                </button>
              </div>
            </div>

            {/* Footer */}
            <div className="p-6 border-t border-gray-700 flex justify-end gap-3">
              <button
                onClick={() => { setShowExclusionsModal(false); setExclusionsInstance(null); }}
                className="px-4 py-2 text-gray-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={saveExclusions}
                disabled={updateExclusionsMutation.isPending}
                className="flex items-center gap-2 px-4 py-2 bg-amber-600 rounded-lg hover:bg-amber-700 text-white disabled:opacity-50"
              >
                {updateExclusionsMutation.isPending ? (
                  <>
                    <ArrowPathIcon className="h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <CheckCircleIcon className="h-4 w-4" />
                    Save & Redeploy WAF
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Logs Modal */}
      {showLogsModal && logsInstance && (
        <LogsModal
          instance={logsInstance}
          onClose={() => { setShowLogsModal(false); setLogsInstance(null); }}
        />
      )}
    </div>
  );
}
