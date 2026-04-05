import { useState, useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { serviceApi } from '../../services/api';
import { useConfirm } from '../../components/ConfirmModal';
import ServiceRoutes from './ServiceRoutes';
import {
  ArrowLeftIcon,
  ArrowPathIcon,
  TrashIcon,
  PencilIcon,
  PlusIcon,
  CheckIcon,
  XMarkIcon,
  ServerIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';
import type { Service, ServiceStatus, ServiceBackend } from '../../types/models';
import type { AxiosError, AxiosResponse } from 'axios';

const statusColors: Record<ServiceStatus, string> = {
  ONLINE: 'bg-green-500/20 text-green-300 border-green-500/50',
  OFFLINE: 'bg-red-500/20 text-red-300 border-red-500/50',
  UNKNOWN: 'bg-gray-500/20 text-gray-300 border-gray-500/50',
  MAINTENANCE: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/50',
};

const envColors: Record<string, string> = {
  production: 'bg-red-500/20 text-red-300',
  staging: 'bg-yellow-500/20 text-yellow-300',
  development: 'bg-blue-500/20 text-blue-300',
  testing: 'bg-purple-500/20 text-purple-300',
};

const inputClass = 'w-full px-4 py-2.5 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';

interface InfoForm {
  name: string; description: string; protocol: string;
  environment: string; healthEndpoint: string; tags: string;
}

export default function ServiceDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [isEditingInfo, setIsEditingInfo] = useState(false);
  const [isEditingBackends, setIsEditingBackends] = useState(false);
  const [infoForm, setInfoForm] = useState<InfoForm>({ name: '', description: '', protocol: 'http', environment: '', healthEndpoint: '', tags: '' });
  const [backends, setBackends] = useState<{ url: string; weight: number }[]>([]);

  const { data: service, isLoading } = useQuery<Service>({
    queryKey: ['service', id],
    queryFn: () => serviceApi.getService(id!).then((r: AxiosResponse) => r.data),
    enabled: !!id,
  });

  useEffect(() => {
    if (service) {
      setInfoForm({
        name: service.name || '', description: service.description || '',
        protocol: service.protocol || 'http', environment: service.environment || '',
        healthEndpoint: service.healthEndpoint || '', tags: service.tags?.join(', ') || '',
      });
    }
  }, [service]);

  const refreshQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['service', id] });
    queryClient.invalidateQueries({ queryKey: ['services'] });
  };

  const healthMut = useMutation({
    mutationFn: () => serviceApi.checkHealth(id!),
    onSuccess: (data: AxiosResponse<{ status: string }>) => { toast.success(`Status: ${data.data.status}`); refreshQueries(); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || 'Health check failed'),
  });

  const deleteMut = useMutation({
    mutationFn: () => serviceApi.deleteService(id!),
    onSuccess: () => { toast.success('Service archived'); refreshQueries(); navigate('/services'); },
  });

  const updateMut = useMutation({
    mutationFn: (data: Record<string, unknown>) => serviceApi.updateService(id!, data),
    onSuccess: () => { toast.success('Service updated'); refreshQueries(); setIsEditingInfo(false); setIsEditingBackends(false); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || 'Update failed'),
  });

  const handleArchive = async () => {
    if (!service) return;
    if (await confirm({ title: 'Archive service', message: `Archive "${service.name}"? It can be restored within 30 days.`, confirmLabel: 'Archive', variant: 'warning' })) {
      deleteMut.mutate();
    }
  };

  const handleSaveInfo = () => {
    updateMut.mutate({
      name: infoForm.name, description: infoForm.description, protocol: infoForm.protocol,
      environment: infoForm.environment, healthEndpoint: infoForm.healthEndpoint,
      tags: infoForm.tags ? infoForm.tags.split(',').map(t => t.trim()).filter(Boolean) : [],
    });
  };

  const handleSaveBackends = () => {
    updateMut.mutate({ loadBalancer: backends.length > 0, backends: backends.filter(b => b.url.trim()) });
  };

  const getServiceUrl = (svc: Service): string => {
    if (svc.backends?.length) return svc.backends[0].url;
    if (svc.host) return `${svc.protocol || 'http'}://${svc.host}:${svc.port || 80}`;
    return '';
  };

  const startEditBackends = () => {
    const existing = (service?.backends || []).map(b => ({ url: b.url, weight: b.weight || 1 }));
    // If no backends but has legacy host:port, seed the form with it
    if (existing.length === 0 && service?.host) {
      existing.push({ url: `${service.protocol || 'http'}://${service.host}:${service.port || 80}`, weight: 1 });
    }
    setBackends(existing);
    setIsEditingBackends(true);
  };

  if (isLoading) {
    return <div className="p-8 flex justify-center py-24"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" /></div>;
  }
  if (!service) {
    return (
      <div className="p-8 max-w-5xl mx-auto">
        <button onClick={() => navigate('/services')} className="flex items-center gap-2 text-gray-400 hover:text-white mb-4"><ArrowLeftIcon className="h-4 w-4" /> Back to Services</button>
        <div className="text-center py-24 text-gray-400">Service not found</div>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-8">
      {/* Header */}
      <div>
        <button onClick={() => navigate('/services')} className="flex items-center gap-2 text-gray-400 hover:text-white mb-6 transition-colors">
          <ArrowLeftIcon className="h-4 w-4" /> Back to Services
        </button>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className={`p-3 rounded-xl ${service.status === 'ONLINE' ? 'bg-green-500/20' : 'bg-gray-700'}`}>
              <ServerIcon className={`h-7 w-7 ${service.status === 'ONLINE' ? 'text-green-400' : 'text-gray-400'}`} />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-white">{service.name}</h1>
              {getServiceUrl(service) && (
                <p className="text-sm text-gray-400 font-mono mt-0.5">{getServiceUrl(service)}</p>
              )}
              <div className="flex items-center gap-2 mt-1.5">
                <span className={`text-xs px-2 py-0.5 rounded border ${statusColors[service.status]}`}>{service.status}</span>
                {service.environment && (
                  <span className={`text-xs px-2 py-0.5 rounded ${envColors[service.environment] || 'bg-gray-700 text-gray-300'}`}>{service.environment}</span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => healthMut.mutate()} disabled={healthMut.isPending}
              className="flex items-center gap-2 px-4 py-2 bg-gray-700 rounded-lg hover:bg-gray-600 text-gray-300 transition-colors">
              <ArrowPathIcon className={`h-4 w-4 ${healthMut.isPending ? 'animate-spin' : ''}`} /> Health Check
            </button>
          </div>
        </div>
      </div>

      {/* Informations */}
      <div className="bg-gray-800 rounded-xl border border-gray-700 p-6">
        <div className="flex items-center justify-between border-b border-gray-700 pb-4 mb-6">
          <h2 className="text-lg font-semibold text-white">Informations</h2>
          {!isEditingInfo && <button onClick={() => setIsEditingInfo(true)} className="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg"><PencilIcon className="h-4 w-4" /></button>}
        </div>
        {isEditingInfo ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-6">
              <div><label className="text-sm text-gray-400 mb-1 block">Name</label><input type="text" value={infoForm.name} onChange={e => setInfoForm({ ...infoForm, name: e.target.value })} className={inputClass} /></div>
              <div><label className="text-sm text-gray-400 mb-1 block">Protocol</label>
                <select value={infoForm.protocol} onChange={e => setInfoForm({ ...infoForm, protocol: e.target.value })} className={inputClass}>
                  <option value="http">HTTP</option><option value="https">HTTPS</option><option value="h2c">H2C</option><option value="tcp">TCP</option><option value="udp">UDP</option>
                </select></div>
              <div><label className="text-sm text-gray-400 mb-1 block">Environment</label>
                <select value={infoForm.environment} onChange={e => setInfoForm({ ...infoForm, environment: e.target.value })} className={inputClass}>
                  <option value="">None</option><option value="production">Production</option><option value="staging">Staging</option><option value="development">Development</option><option value="testing">Testing</option>
                </select></div>
              <div><label className="text-sm text-gray-400 mb-1 block">Health Endpoint</label><input type="text" value={infoForm.healthEndpoint} onChange={e => setInfoForm({ ...infoForm, healthEndpoint: e.target.value })} placeholder="/health" className={inputClass} /></div>
            </div>
            <div><label className="text-sm text-gray-400 mb-1 block">Description</label><input type="text" value={infoForm.description} onChange={e => setInfoForm({ ...infoForm, description: e.target.value })} className={inputClass} /></div>
            <div><label className="text-sm text-gray-400 mb-1 block">Tags</label><input type="text" value={infoForm.tags} onChange={e => setInfoForm({ ...infoForm, tags: e.target.value })} placeholder="api, backend, nodejs" className={inputClass} /></div>
            <div className="flex justify-end gap-3 pt-2">
              <button onClick={() => setIsEditingInfo(false)} className="px-4 py-2 text-gray-400 hover:text-white transition-colors">Cancel</button>
              <button onClick={handleSaveInfo} disabled={updateMut.isPending} className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white disabled:opacity-50">{updateMut.isPending ? 'Saving...' : 'Save'}</button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-6">
            <InfoCard label="Name" value={service.name} />
            <InfoCard label="Protocol" value={service.protocol?.toUpperCase()} />
            <InfoCard label="Description" value={service.description || '-'} />
            <InfoCard label="Environment" value={service.environment || '-'} />
            <InfoCard label="Health Endpoint" value={service.healthEndpoint || '-'} />
            <InfoCard label="Tags" value={service.tags?.length ? service.tags.join(', ') : '-'} />
          </div>
        )}
      </div>

      {/* Backends */}
      <div className="bg-gray-800 rounded-xl border border-gray-700 p-6">
        <div className="flex items-center justify-between border-b border-gray-700 pb-4 mb-6">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-semibold text-white">Backends</h2>
            <span className="text-sm text-gray-400">({service.backends?.length || (service.host ? 1 : 0)})</span>
            {service.lbStrategy && <span className="text-xs text-gray-500">Strategy: {service.lbStrategy.toLowerCase().replace('_', ' ')}</span>}
          </div>
          {!isEditingBackends && <button onClick={startEditBackends} className="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg"><PencilIcon className="h-4 w-4" /></button>}
        </div>
        {isEditingBackends ? (
          <div className="space-y-3">
            {backends.map((b, i) => (
              <div key={i} className="flex items-center gap-3">
                <input type="text" value={b.url} onChange={e => { const u = [...backends]; u[i] = { ...u[i], url: e.target.value }; setBackends(u); }}
                  placeholder="http://10.0.0.1:8080" className={inputClass + ' flex-1 font-mono'} />
                {service.lbStrategy === 'WEIGHTED' && (
                  <input type="number" value={b.weight} min={1} onChange={e => { const u = [...backends]; u[i] = { ...u[i], weight: parseInt(e.target.value) || 1 }; setBackends(u); }}
                    className="w-20 px-3 py-2.5 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-primary-500/50" />
                )}
                <button onClick={() => setBackends(backends.filter((_, j) => j !== i))} className="p-2 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg"><XMarkIcon className="h-5 w-5" /></button>
              </div>
            ))}
            <button onClick={() => setBackends([...backends, { url: '', weight: 1 }])} className="flex items-center gap-1 text-sm text-primary-400 hover:text-primary-300 py-1">
              <PlusIcon className="h-4 w-4" /> Add backend
            </button>
            <div className="flex justify-end gap-3 pt-2">
              <button onClick={() => setIsEditingBackends(false)} className="px-4 py-2 text-gray-400 hover:text-white transition-colors">Cancel</button>
              <button onClick={handleSaveBackends} disabled={updateMut.isPending} className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white disabled:opacity-50">{updateMut.isPending ? 'Saving...' : 'Save'}</button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {service.backends?.map((b: ServiceBackend, i: number) => (
              <div key={b.id || i} className="p-4 bg-gray-900/50 rounded-lg flex items-center gap-3">
                <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${b.healthy !== false ? 'bg-green-400' : 'bg-red-400'}`} />
                <span className="text-base font-mono text-white flex-1">{b.url}</span>
                {service.lbStrategy === 'WEIGHTED' && b.weight && <span className="text-sm text-gray-500">weight: {b.weight}</span>}
              </div>
            ))}
            {(!service.backends || service.backends.length === 0) && (
              service.host ? (
                <div className="p-4 bg-gray-900/50 rounded-lg flex items-center gap-3">
                  <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${service.status === 'ONLINE' ? 'bg-green-400' : 'bg-gray-400'}`} />
                  <span className="text-base font-mono text-white flex-1">{getServiceUrl(service)}</span>
                  <span className="text-xs text-amber-400">legacy (host:port)</span>
                </div>
              ) : (
                <p className="text-gray-500 text-center py-4">No backends configured</p>
              )
            )}
          </div>
        )}
      </div>

      {/* Routes */}
      <ServiceRoutes service={service} onRefresh={refreshQueries} />

      {/* Danger Zone */}
      <div className="bg-gray-800 rounded-xl border border-red-500/20 p-6">
        <div className="flex items-center gap-2 mb-3">
          <ExclamationTriangleIcon className="h-5 w-5 text-red-400" />
          <h3 className="text-red-400 font-medium">Danger Zone</h3>
        </div>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-gray-300">Archive this service</p>
            <p className="text-xs text-gray-500 mt-0.5">The service can be restored within 30 days.</p>
          </div>
          <button onClick={handleArchive}
            className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors">
            <TrashIcon className="h-4 w-4" /> Archive
          </button>
        </div>
      </div>
    </div>
  );
}

function InfoCard({ label, value }: { label: string; value: string | undefined }) {
  return (
    <div className="p-4 bg-gray-900/50 rounded-lg">
      <p className="text-sm text-gray-400 mb-1">{label}</p>
      <p className="text-base text-white">{value || '-'}</p>
    </div>
  );
}
