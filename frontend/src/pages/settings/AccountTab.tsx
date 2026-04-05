import { useAuthStore } from '../../stores/authStore';

export default function AccountTab() {
  const { user } = useAuthStore();

  return (
    <div className="space-y-8">
      <div>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-4">Account Information</h3>
        <p className="text-xs text-gray-500 mb-4">Account details are managed through your identity provider (Keycloak).</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 bg-gray-900/50 rounded-lg">
            <p className="text-xs text-gray-400 mb-1">Name</p>
            <p className="text-white font-medium">{user?.name || user?.username || 'N/A'}</p>
          </div>
          <div className="p-4 bg-gray-900/50 rounded-lg">
            <p className="text-xs text-gray-400 mb-1">Email</p>
            <p className="text-white font-medium truncate">{user?.email || 'N/A'}</p>
          </div>
          <div className="p-4 bg-gray-900/50 rounded-lg">
            <p className="text-xs text-gray-400 mb-1">Role</p>
            <p className="text-white font-medium">{user?.role || 'N/A'}</p>
          </div>
          <div className="p-4 bg-gray-900/50 rounded-lg">
            <p className="text-xs text-gray-400 mb-1">User ID</p>
            <p className="text-white font-mono text-xs truncate">{user?.id || 'N/A'}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
