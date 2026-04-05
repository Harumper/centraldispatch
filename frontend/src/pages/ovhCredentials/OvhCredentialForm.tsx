import { useState } from 'react';

export interface OvhFormData {
  name: string;
  appKey: string;
  appSecret: string;
  consumerKey: string;
  endpoint: string;
}

interface Endpoint {
  value: string;
  label: string;
}

interface OvhCredentialFormProps {
  onSubmit: (e: React.FormEvent<HTMLFormElement>, data: OvhFormData) => void;
  onClose: () => void;
}

const endpoints: Endpoint[] = [
  { value: 'ovh-eu', label: 'OVH Europe (ovh-eu)' },
  { value: 'ovh-us', label: 'OVH US (ovh-us)' },
  { value: 'ovh-ca', label: 'OVH Canada (ovh-ca)' },
  { value: 'kimsufi-eu', label: 'Kimsufi Europe' },
  { value: 'kimsufi-ca', label: 'Kimsufi Canada' },
  { value: 'soyoustart-eu', label: 'So You Start Europe' },
  { value: 'soyoustart-ca', label: 'So You Start Canada' },
];

const INPUT_CLASS = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';

export default function OvhCredentialForm({ onSubmit, onClose }: OvhCredentialFormProps) {
  const [formData, setFormData] = useState<OvhFormData>({
    name: '', appKey: '', appSecret: '', consumerKey: '', endpoint: 'ovh-eu',
  });

  return (
    <div className="fixed inset-0 bg-surface-overlay flex items-center justify-center z-50">
      <div className="bg-surface-secondary rounded-xl p-6 w-full max-w-md border border-border">
        <h2 className="text-xl font-semibold text-content-primary mb-4">Add OVH Credential</h2>
        <form onSubmit={(e) => onSubmit(e, formData)} className="space-y-4">
          <div>
            <label className="block text-sm text-content-secondary mb-1">Name</label>
            <input type="text" value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="My OVH Account" className={INPUT_CLASS} required />
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">Endpoint</label>
            <select value={formData.endpoint}
              onChange={(e) => setFormData({ ...formData, endpoint: e.target.value })}
              className={INPUT_CLASS}>
              {endpoints.map((ep) => (
                <option key={ep.value} value={ep.value}>{ep.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">Application Key</label>
            <input type="text" value={formData.appKey}
              onChange={(e) => setFormData({ ...formData, appKey: e.target.value })}
              className={`${INPUT_CLASS} font-mono`} required />
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">Application Secret</label>
            <input type="password" value={formData.appSecret}
              onChange={(e) => setFormData({ ...formData, appSecret: e.target.value })}
              className={`${INPUT_CLASS} font-mono`} required />
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">Consumer Key</label>
            <input type="password" value={formData.consumerKey}
              onChange={(e) => setFormData({ ...formData, consumerKey: e.target.value })}
              className={`${INPUT_CLASS} font-mono`} required />
          </div>
          <div className="flex justify-end gap-3 mt-6">
            <button type="button" onClick={onClose}
              className="px-4 py-2 text-content-secondary hover:text-content-primary transition-colors">
              Cancel
            </button>
            <button type="submit"
              className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-content-primary">
              Add Credential
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export { endpoints };
