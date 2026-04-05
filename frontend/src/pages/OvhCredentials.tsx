import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ovhApi } from '../services/api';
import type { OvhCredential } from '../types/models';
import {
  PlusIcon,
  CloudIcon,
  CheckCircleIcon,
  XCircleIcon,
  EllipsisHorizontalIcon,
} from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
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
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState<string | null>(null);

  const { data: credentials, isLoading } = useQuery<OvhCredentialWithCount[]>({
    queryKey: ['ovh-credentials'],
    queryFn: () => ovhApi.getCredentials().then((res) => res.data),
  });

  const createMutation = useMutation<AxiosResponse, AxiosError<{ error?: string }>, OvhFormData>({
    mutationFn: (data) => ovhApi.createCredential(data as unknown as Record<string, unknown>),
    onSuccess: () => {
      toast.success('Credential added');
      queryClient.invalidateQueries({ queryKey: ['ovh-credentials'] });
      setShowModal(false);
    },
    onError: (error) => toast.error(error.response?.data?.error || 'Failed to add credential'),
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

  const handleCreate = (e: React.FormEvent<HTMLFormElement>, formData: OvhFormData) => {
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

      <div className="bg-blue-500/10 border border-blue-500/30 rounded-xl p-4 mb-6">
        <h3 className="text-blue-400 font-medium mb-2">How to get OVH API credentials</h3>
        <ol className="text-sm text-gray-300 space-y-1 list-decimal list-inside">
          <li>Go to <a href="https://api.ovh.com/createToken/" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">https://api.ovh.com/createToken/</a></li>
          <li>Log in, set validity to &quot;Unlimited&quot;, add rights: GET/POST/PUT/DELETE on /domain/*</li>
          <li>Copy the Application Key, Application Secret, and Consumer Key</li>
        </ol>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
        </div>
      ) : credentials && credentials.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {credentials.map((cred) => (
            <div key={cred.id} className="bg-gray-800 rounded-xl p-6 border border-gray-700 flex flex-col">
              <div className="flex items-start justify-between mb-4">
                <div className="p-3 bg-blue-500/20 rounded-lg">
                  <CloudIcon className="h-6 w-6 text-blue-400" />
                </div>
                <div className="relative">
                  <button onClick={() => setMenuOpen(menuOpen === cred.id ? null : cred.id)}
                    className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg transition-colors">
                    <EllipsisHorizontalIcon className="h-5 w-5" />
                  </button>
                  {menuOpen === cred.id && (
                    <div className="absolute right-0 mt-1 w-44 bg-gray-700 border border-gray-600 rounded-lg shadow-lg z-10">
                      <button
                        onClick={() => { setMenuOpen(null); testMutation.mutate(cred.id); }}
                        disabled={testingId === cred.id}
                        className="w-full text-left px-4 py-2 text-sm text-gray-300 hover:bg-gray-600 rounded-lg transition-colors disabled:opacity-50"
                      >
                        {testingId === cred.id ? 'Testing...' : 'Test Connection'}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <h3 className="text-lg font-semibold text-white mb-2">{cred.name}</h3>
              <div className="flex items-center gap-2 mb-3">
                <span className="text-xs px-2 py-1 rounded bg-gray-700 text-gray-300">{cred.endpoint}</span>
                {cred.isActive ? (
                  <span className="flex items-center text-xs text-green-400"><CheckCircleIcon className="h-3.5 w-3.5 mr-0.5" />Active</span>
                ) : (
                  <span className="flex items-center text-xs text-red-400"><XCircleIcon className="h-3.5 w-3.5 mr-0.5" />Inactive</span>
                )}
              </div>

              <div className="text-sm text-gray-400 space-y-1 mb-4 flex-1">
                <p>{cred._count?.domains || 0} domains linked</p>
                {cred.lastUsedAt && <p>Last used: {new Date(cred.lastUsedAt).toLocaleDateString()}</p>}
              </div>

              <button onClick={() => navigate(`/ovh/${cred.id}`)}
                className="w-full px-4 py-2 text-sm bg-gray-700 text-gray-300 rounded-lg hover:bg-gray-600 hover:text-white transition-colors">
                Details
              </button>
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
          onSubmit={handleCreate}
          onClose={() => setShowModal(false)}
        />
      )}
    </div>
  );
}
