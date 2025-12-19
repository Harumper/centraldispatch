import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { serviceApi } from '../services/api';
import {
  PlusIcon,
  TrashIcon,
  CogIcon,
  ArrowPathIcon,
  ServerIcon,
  SignalIcon,
  SignalSlashIcon,
} from '@heroicons/react/24/outline';

export default function Services() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editingService, setEditingService] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    host: '',
    port: 80,
    protocol: 'http',
    healthEndpoint: '',
    environment: '',
    tags: '',
  });

  const { data: services, isLoading } = useQuery({
    queryKey: ['services'],
    queryFn: () => serviceApi.getServices().then((res) => res.data),
  });

  const createMutation = useMutation({
    mutationFn: (data) => serviceApi.createService(data),
    onSuccess: () => {
      toast.success('Service created');
      queryClient.invalidateQueries(['services']);
      setShowModal(false);
      resetForm();
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to create');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => serviceApi.updateService(id, data),
    onSuccess: () => {
      toast.success('Service updated');
      queryClient.invalidateQueries(['services']);
      setShowModal(false);
      resetForm();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => serviceApi.deleteService(id),
    onSuccess: () => {
      toast.success('Service deleted');
      queryClient.invalidateQueries(['services']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to delete');
    },
  });

  const healthCheckMutation = useMutation({
    mutationFn: (id) => serviceApi.checkHealth(id),
    onSuccess: (data) => {
      toast.success(`Status: ${data.data.status}`);
      queryClient.invalidateQueries(['services']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Health check failed');
    },
  });

  const checkAllHealthMutation = useMutation({
    mutationFn: () => serviceApi.checkAllHealth(),
    onSuccess: (data) => {
      const online = data.data.filter((s) => s.status === 'ONLINE').length;
      toast.success(`Health check complete: ${online}/${data.data.length} online`);
      queryClient.invalidateQueries(['services']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Health check failed');
    },
  });

  const resetForm = () => {
    setFormData({
      name: '',
      description: '',
      host: '',
      port: 80,
      protocol: 'http',
      healthEndpoint: '',
      environment: '',
      tags: '',
    });
    setEditingService(null);
  };

  const handleEdit = (service) => {
    setEditingService(service);
    setFormData({
      name: service.name,
      description: service.description || '',
      host: service.host,
      port: service.port,
      protocol: service.protocol,
      healthEndpoint: service.healthEndpoint || '',
      environment: service.environment || '',
      tags: service.tags?.join(', ') || '',
    });
    setShowModal(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const data = {
      ...formData,
      port: parseInt(formData.port, 10),
      tags: formData.tags
        ? formData.tags.split(',').map((t) => t.trim()).filter(Boolean)
        : [],
    };

    if (editingService) {
      updateMutation.mutate({ id: editingService.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  const statusColors = {
    ONLINE: 'bg-green-500/20 text-green-300',
    OFFLINE: 'bg-red-500/20 text-red-300',
    UNKNOWN: 'bg-gray-500/20 text-gray-300',
    MAINTENANCE: 'bg-yellow-500/20 text-yellow-300',
  };

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white">Services</h1>
          <p className="text-gray-400 mt-1">Manage your backend services and applications</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => checkAllHealthMutation.mutate()}
            disabled={checkAllHealthMutation.isPending}
            className="flex items-center px-4 py-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors text-white disabled:opacity-50"
          >
            <ArrowPathIcon className={`h-5 w-5 mr-2 ${checkAllHealthMutation.isPending ? 'animate-spin' : ''}`} />
            Check All Health
          </button>
          <button
            onClick={() => {
              resetForm();
              setShowModal(true);
            }}
            className="flex items-center px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white"
          >
            <PlusIcon className="h-5 w-5 mr-2" />
            Add Service
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500"></div>
        </div>
      ) : services?.length > 0 ? (
        <div className="grid gap-4">
          {services.map((service) => (
            <div
              key={service.id}
              className="bg-gray-800 rounded-xl p-6 border border-gray-700"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-start">
                  <div className={`p-3 rounded-lg mr-4 ${
                    service.status === 'ONLINE' ? 'bg-green-500/20' : 'bg-gray-700'
                  }`}>
                    <ServerIcon className={`h-6 w-6 ${
                      service.status === 'ONLINE' ? 'text-green-400' : 'text-gray-400'
                    }`} />
                  </div>
                  <div>
                    <div className="flex items-center gap-3">
                      <h3 className="text-lg font-semibold text-white">
                        {service.name}
                      </h3>
                      <span className={`text-xs px-2 py-1 rounded ${statusColors[service.status]}`}>
                        {service.status}
                      </span>
                    </div>
                    {service.description && (
                      <p className="text-gray-400 text-sm mt-1">{service.description}</p>
                    )}
                    <div className="flex gap-4 mt-2 text-sm text-gray-400">
                      <span className="flex items-center font-mono">
                        {service.status === 'ONLINE' ? (
                          <SignalIcon className="h-4 w-4 mr-1 text-green-400" />
                        ) : (
                          <SignalSlashIcon className="h-4 w-4 mr-1 text-red-400" />
                        )}
                        {service.protocol}://{service.host}:{service.port}
                      </span>
                      {service.environment && (
                        <span className="px-2 py-0.5 bg-gray-700 rounded text-xs">
                          {service.environment}
                        </span>
                      )}
                      <span>{service._count?.routes || 0} routes</span>
                    </div>
                    {service.tags?.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {service.tags.map((tag, idx) => (
                          <span
                            key={idx}
                            className="text-xs px-2 py-0.5 bg-gray-700 rounded text-gray-300"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                    {service.lastCheckedAt && (
                      <p className="text-xs text-gray-500 mt-2">
                        Last checked: {new Date(service.lastCheckedAt).toLocaleString()}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => healthCheckMutation.mutate(service.id)}
                    disabled={healthCheckMutation.isPending}
                    className="p-2 text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors"
                    title="Check Health"
                  >
                    <ArrowPathIcon className={`h-5 w-5 ${healthCheckMutation.isPending ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    onClick={() => handleEdit(service)}
                    className="p-2 text-gray-400 hover:bg-gray-700 rounded-lg transition-colors"
                    title="Edit"
                  >
                    <CogIcon className="h-5 w-5" />
                  </button>
                  <button
                    onClick={() => {
                      if (confirm('Delete this service?')) {
                        deleteMutation.mutate(service.id);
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
          <ServerIcon className="h-12 w-12 text-gray-500 mx-auto mb-4" />
          <p className="text-gray-400">No services yet</p>
          <button
            onClick={() => setShowModal(true)}
            className="mt-4 text-primary-400 hover:text-primary-300"
          >
            Add your first service
          </button>
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-xl p-6 w-full max-w-md border border-gray-700 max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-semibold text-white mb-4">
              {editingService ? 'Edit Service' : 'New Service'}
            </h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-1">Name</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="My Backend Service"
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
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-gray-400 mb-1">Host</label>
                  <input
                    type="text"
                    value={formData.host}
                    onChange={(e) => setFormData({ ...formData, host: e.target.value })}
                    placeholder="192.168.1.100"
                    className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm text-gray-400 mb-1">Port</label>
                  <input
                    type="number"
                    value={formData.port}
                    onChange={(e) => setFormData({ ...formData, port: e.target.value })}
                    className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Backend Protocol</label>
                <select
                  value={formData.protocol}
                  onChange={(e) => setFormData({ ...formData, protocol: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                >
                  <option value="http">HTTP (web service)</option>
                  <option value="https">HTTPS (web service sécurisé)</option>
                  <option value="h2c">H2C (HTTP/2 sans TLS)</option>
                  <option value="tcp">TCP (connexion brute)</option>
                  <option value="udp">UDP (connexion brute)</option>
                </select>
                <p className="text-xs text-gray-500 mt-1">
                  HTTP/HTTPS pour les services web, TCP/UDP pour les autres
                </p>
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Health Endpoint</label>
                <input
                  type="text"
                  value={formData.healthEndpoint}
                  onChange={(e) => setFormData({ ...formData, healthEndpoint: e.target.value })}
                  placeholder="/health or /api/status"
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                />
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Environment</label>
                <select
                  value={formData.environment}
                  onChange={(e) => setFormData({ ...formData, environment: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                >
                  <option value="">Not specified</option>
                  <option value="production">Production</option>
                  <option value="staging">Staging</option>
                  <option value="development">Development</option>
                  <option value="testing">Testing</option>
                </select>
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Tags (comma separated)</label>
                <input
                  type="text"
                  value={formData.tags}
                  onChange={(e) => setFormData({ ...formData, tags: e.target.value })}
                  placeholder="api, backend, nodejs"
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                />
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
                  {editingService ? 'Update' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
