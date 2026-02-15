interface OvhFormData {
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
  formData: OvhFormData;
  setFormData: React.Dispatch<React.SetStateAction<OvhFormData>>;
  editingId: string | null;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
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

export default function OvhCredentialForm({ formData, setFormData, editingId, onSubmit, onClose }: OvhCredentialFormProps) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-gray-800 rounded-xl p-6 w-full max-w-md border border-gray-700">
        <h2 className="text-xl font-semibold text-white mb-4">
          {editingId ? 'Edit OVH Credential' : 'Add OVH Credential'}
        </h2>
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="block text-sm text-gray-400 mb-1">Name</label>
            <input
              type="text"
              value={formData.name}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, name: e.target.value })}
              placeholder="My OVH Account"
              className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
              required
            />
          </div>
          <div>
            <label className="block text-sm text-gray-400 mb-1">Endpoint</label>
            <select
              value={formData.endpoint}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setFormData({ ...formData, endpoint: e.target.value })}
              className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
            >
              {endpoints.map((ep) => (
                <option key={ep.value} value={ep.value}>{ep.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm text-gray-400 mb-1">
              Application Key {editingId && <span className="text-xs">(leave empty to keep current)</span>}
            </label>
            <input
              type="text"
              value={formData.appKey}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, appKey: e.target.value })}
              placeholder={editingId ? "Leave empty to keep current" : ""}
              className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500 font-mono"
              required={!editingId}
            />
          </div>
          <div>
            <label className="block text-sm text-gray-400 mb-1">
              Application Secret {editingId && <span className="text-xs">(leave empty to keep current)</span>}
            </label>
            <input
              type="password"
              value={formData.appSecret}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, appSecret: e.target.value })}
              placeholder={editingId ? "Leave empty to keep current" : ""}
              className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500 font-mono"
              required={!editingId}
            />
          </div>
          <div>
            <label className="block text-sm text-gray-400 mb-1">
              Consumer Key {editingId && <span className="text-xs">(leave empty to keep current)</span>}
            </label>
            <input
              type="password"
              value={formData.consumerKey}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, consumerKey: e.target.value })}
              placeholder={editingId ? "Leave empty to keep current" : ""}
              className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500 font-mono"
              required={!editingId}
            />
          </div>
          <div className="flex justify-end gap-3 mt-6">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-gray-400 hover:text-white transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white"
            >
              {editingId ? 'Update Credential' : 'Add Credential'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export type { OvhFormData };
