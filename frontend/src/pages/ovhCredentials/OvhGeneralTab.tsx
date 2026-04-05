import { endpoints } from './OvhCredentialForm';

interface InfoCardProps { label: string; value: string }
function InfoCard({ label, value }: InfoCardProps) {
  return (
    <div className="p-4 bg-gray-900/50 rounded-lg">
      <p className="text-xs text-gray-500 mb-1">{label}</p>
      <p className="text-base text-white">{value}</p>
    </div>
  );
}

export interface CredentialDetail {
  id: string;
  name: string;
  endpoint: string;
  isActive: boolean;
  lastUsedAt?: string | null;
  lastError?: string | null;
  createdAt: string;
  domains: { id: string; name: string; provider?: string }[];
  _count?: { domains?: number };
}

interface GeneralTabProps {
  credential: CredentialDetail;
  isEditing: boolean;
  editName: string;
  editEndpoint: string;
  setEditName: (v: string) => void;
  setEditEndpoint: (v: string) => void;
  onStartEdit: () => void;
  onSave: () => void;
  onCancel: () => void;
  showSecrets: boolean;
  setShowSecrets: (v: boolean) => void;
  secrets: { appKey: string; appSecret: string; consumerKey: string };
  setSecrets: (v: { appKey: string; appSecret: string; consumerKey: string }) => void;
  onSaveSecrets: () => void;
}

const INPUT_CLASS = 'w-full px-4 py-2.5 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-primary-500/50';

export default function OvhGeneralTab({ credential, isEditing, editName, editEndpoint, setEditName,
  setEditEndpoint, onStartEdit, onSave, onCancel, showSecrets, setShowSecrets, secrets, setSecrets,
  onSaveSecrets }: GeneralTabProps) {
  return (
    <div className="space-y-8">
      {/* Information Section */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider">Information</h3>
          {!isEditing ? (
            <button onClick={onStartEdit} className="text-sm text-primary-400 hover:text-primary-300">Edit</button>
          ) : (
            <div className="flex gap-2">
              <button onClick={onCancel} className="text-sm text-gray-400 hover:text-white">Cancel</button>
              <button onClick={onSave} className="text-sm text-primary-400 hover:text-primary-300 font-medium">Save</button>
            </div>
          )}
        </div>
        {!isEditing ? (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <InfoCard label="Name" value={credential.name} />
            <InfoCard label="Endpoint" value={credential.endpoint} />
            <InfoCard label="Status" value={credential.isActive ? 'Active' : 'Inactive'} />
            <InfoCard label="Created" value={new Date(credential.createdAt).toLocaleDateString()} />
            <InfoCard label="Last Used" value={credential.lastUsedAt ? new Date(credential.lastUsedAt).toLocaleDateString() : 'Never'} />
            <InfoCard label="Domains" value={String(credential.domains.length)} />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-gray-400 mb-1">Name</label>
              <input type="text" value={editName} onChange={(e) => setEditName(e.target.value)}
                className={INPUT_CLASS} />
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-1">Endpoint</label>
              <select value={editEndpoint} onChange={(e) => setEditEndpoint(e.target.value)} className={INPUT_CLASS}>
                {endpoints.map((ep) => (
                  <option key={ep.value} value={ep.value}>{ep.label}</option>
                ))}
              </select>
            </div>
          </div>
        )}
        {credential.lastError && !credential.isActive && (
          <div className="mt-4 p-3 bg-red-500/10 border border-red-500/20 rounded-lg">
            <p className="text-sm text-red-400">Last error: {credential.lastError}</p>
          </div>
        )}
      </div>

      {/* API Secrets Section */}
      <div>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-4">API Secrets</h3>
        <div className="grid grid-cols-3 gap-4 mb-4">
          <InfoCard label="App Key" value="••••••••" />
          <InfoCard label="App Secret" value="••••••••" />
          <InfoCard label="Consumer Key" value="••••••••" />
        </div>
        {!showSecrets && isEditing && (
          <button onClick={() => setShowSecrets(true)}
            className="px-4 py-2 text-sm bg-gray-700 text-gray-300 rounded-lg hover:bg-gray-600 transition-colors">
            Update Secrets
          </button>
        )}
        {showSecrets && (
          <div className="border border-gray-600 rounded-lg p-4 space-y-3">
            <p className="text-xs text-gray-500">All three fields are required when updating secrets.</p>
            <div>
              <label className="block text-sm text-gray-400 mb-1">Application Key</label>
              <input type="text" value={secrets.appKey}
                onChange={(e) => setSecrets({ ...secrets, appKey: e.target.value })}
                className={`${INPUT_CLASS} font-mono`} />
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-1">Application Secret</label>
              <input type="password" value={secrets.appSecret}
                onChange={(e) => setSecrets({ ...secrets, appSecret: e.target.value })}
                className={`${INPUT_CLASS} font-mono`} />
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-1">Consumer Key</label>
              <input type="password" value={secrets.consumerKey}
                onChange={(e) => setSecrets({ ...secrets, consumerKey: e.target.value })}
                className={`${INPUT_CLASS} font-mono`} />
            </div>
            <div className="flex gap-2">
              <button onClick={() => setShowSecrets(false)}
                className="px-4 py-2 text-sm text-gray-400 hover:text-white transition-colors">Cancel</button>
              <button onClick={onSaveSecrets}
                className="px-4 py-2 text-sm bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors">
                Save Secrets
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
