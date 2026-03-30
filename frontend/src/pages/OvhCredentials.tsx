import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ovhApi } from '../services/api';
import { useConfirm } from '../components/ConfirmModal';
import type { OvhCredential } from '../types/models';
import {
  PlusIcon,
  TrashIcon,
  PencilIcon,
  CheckCircleIcon,
  XCircleIcon,
  CloudIcon,
} from '@heroicons/react/24/outline';
import { AxiosError, AxiosResponse } from 'axios';
import OvhCredentialForm from './ovhCredentials/OvhCredentialForm';
import type { OvhFormData } from './ovhCredentials/OvhCredentialForm';

interface OvhCredentialWithCount extends OvhCredential {
  _count?: { domains?: number };
}

interface TestConnectionResponse {
  success: boolean;
  account?: { nichandle: string };
  error?: string;
}

export default function OvhCredentials() {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [showModal, setShowModal] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [formData, setFormData] = useState<OvhFormData>({
    name: '', appKey: '', appSecret: '', consumerKey: '', endpoint: 'ovh-eu',
  });

  const { data: credentials, isLoading } = useQuery<OvhCredentialWithCount[]>({
    queryKey: ['ovh-credentials'],
    queryFn: () => ovhApi.getCredentials().then((res) => res.data),
  });

  const createMutation = useMutation<AxiosResponse, AxiosError<{ error?: string }>, OvhFormData>({
    mutationFn: (data) => editingId ? ovhApi.updateCredential(editingId, data as unknown as Record<string, unknown>) : ovhApi.createCredential(data as unknown as Record<string, unknown>),
    onSuccess: () => {
      toast.success(editingId ? 'Credential updated' : 'Credential added');
      queryClient.invalidateQueries({ queryKey: ['ovh-credentials'] });
      setShowModal(false);
      resetForm();
    },
    onError: (error) => toast.error(error.response?.data?.error || `Failed to ${editingId ? 'update' : 'add'} credential`),
  });

  const deleteMutation = useMutation<AxiosResponse, AxiosError<{ error?: string }>, string>({
    mutationFn: (id) => ovhApi.deleteCredential(id),
    onSuccess: () => { toast.success('Credential deleted'); queryClient.invalidateQueries({ queryKey: ['ovh-credentials'] }); },
    onError: (error) => toast.error(error.response?.data?.error || 'Failed to delete'),
  });

  const testMutation = useMutation<AxiosResponse<TestConnectionResponse>, AxiosError<{ error?: string }>, string>({
    mutationFn: (id) => { setTestingId(id); return ovhApi.testConnection(id); },
    onSuccess: (response) => {
      if (response.data.success) toast.success(`Connected as ${response.data.account?.nichandle}`);
      else toast.error(response.data.error || 'Connection failed');
      setTestingId(null);
      queryClient.invalidateQueries({ queryKey: ['ovh-credentials'] });
    },
    onError: (error) => { toast.error(error.response?.data?.error || 'Connection test failed'); setTestingId(null); },
  });

  const resetForm = (): void => {
    setFormData({ name: '', appKey: '', appSecret: '', consumerKey: '', endpoint: 'ovh-eu' });
    setEditingId(null);
  };

  const handleEdit = (cred: OvhCredentialWithCount): void => {
    setEditingId(cred.id);
    setFormData({ name: cred.name, appKey: '', appSecret: '', consumerKey: '', endpoint: cred.endpoint });
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    createMutation.mutate(formData);
  };

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white">OVH Credentials</h1>
          <p className="text-gray-400 mt-1">Manage your OVH API credentials</p>
        </div>
        <button onClick={() => setShowModal(true)} className="flex items-center px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white">
          <PlusIcon className="h-5 w-5 mr-2" />
          Add Credential
        </button>
      </div>

      {/* Info box */}
      <div className="bg-blue-500/10 border border-blue-500/30 rounded-xl p-4 mb-6">
        <h3 className="text-blue-400 font-medium mb-2">How to get OVH API credentials</h3>
        <ol className="text-sm text-gray-300 space-y-1 list-decimal list-inside">
          <li>Go to <a href="https://api.ovh.com/createToken/" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">https://api.ovh.com/createToken/</a></li>
          <li>Log in with your OVH account</li>
          <li>Set validity to "Unlimited"</li>
          <li>Add rights: GET/POST/PUT/DELETE on /domain/*</li>
          <li>Copy the Application Key, Application Secret, and Consumer Key</li>
        </ol>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500"></div>
        </div>
      ) : credentials && credentials.length > 0 ? (
        <div className="grid gap-4">
          {credentials.map((cred) => (
            <div key={cred.id} className="bg-gray-800 rounded-xl p-6 border border-gray-700">
              <div className="flex items-start justify-between">
                <div className="flex items-start">
                  <div className="p-3 bg-blue-500/20 rounded-lg mr-4">
                    <CloudIcon className="h-6 w-6 text-blue-400" />
                  </div>
                  <div>
                    <div className="flex items-center gap-3">
                      <h3 className="text-lg font-semibold text-white">{cred.name}</h3>
                      <span className="text-xs px-2 py-1 rounded bg-gray-700 text-gray-300">{cred.endpoint}</span>
                      {cred.isActive ? (
                        <span className="flex items-center text-xs text-green-400"><CheckCircleIcon className="h-4 w-4 mr-1" />Active</span>
                      ) : (
                        <span className="flex items-center text-xs text-red-400"><XCircleIcon className="h-4 w-4 mr-1" />Inactive</span>
                      )}
                    </div>
                    <div className="flex gap-4 mt-2 text-sm text-gray-400">
                      <span>{cred._count?.domains || 0} domains linked</span>
                      {cred.lastUsedAt && <span>Last used: {new Date(cred.lastUsedAt).toLocaleDateString()}</span>}
                    </div>
                    {cred.lastError && <p className="text-red-400 text-sm mt-2">{cred.lastError}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => testMutation.mutate(cred.id)}
                    disabled={testingId === cred.id}
                    className="px-4 py-2 text-sm bg-blue-500/20 text-blue-400 rounded-lg hover:bg-blue-500/30 transition-colors disabled:opacity-50"
                  >
                    {testingId === cred.id ? 'Testing...' : 'Test Connection'}
                  </button>
                  <button onClick={() => handleEdit(cred)} className="p-2 text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors" title="Edit">
                    <PencilIcon className="h-5 w-5" />
                  </button>
                  <button
                    onClick={async () => { if (await confirm({ title: 'Delete Credential', message: 'Delete this credential?', confirmLabel: 'Delete', variant: 'danger' })) deleteMutation.mutate(cred.id); }}
                    className="p-2 text-red-400 hover:bg-red-500/20 rounded-lg transition-colors" title="Delete"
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
          <CloudIcon className="h-12 w-12 text-gray-500 mx-auto mb-4" />
          <p className="text-gray-400">No OVH credentials yet</p>
          <button onClick={() => setShowModal(true)} className="mt-4 text-primary-400 hover:text-primary-300">Add your first credential</button>
        </div>
      )}

      {showModal && (
        <OvhCredentialForm
          formData={formData}
          setFormData={setFormData}
          editingId={editingId}
          onSubmit={handleSubmit}
          onClose={() => { setShowModal(false); resetForm(); }}
        />
      )}
    </div>
  );
}
