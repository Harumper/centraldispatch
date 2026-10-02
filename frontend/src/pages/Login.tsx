// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuthStore } from '../stores/authStore';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import toast from 'react-hot-toast';

const API_URL = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:23000`;

// Set by the axios interceptor when the API answered 403 ACCOUNT_INACTIVE.
const REASON_MESSAGES: Record<string, string> = {
  inactive: 'Your account has been deactivated. Contact an administrator to regain access.',
  pending: 'Your account is pending approval. An administrator has to activate it before you can sign in.',
};

export default function Login() {
  const { isAuthenticated, login, checkAuth } = useAuthStore();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const reasonMessage = REASON_MESSAGES[searchParams.get('reason') ?? ''];
  const [showEmergency, setShowEmergency] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => { checkAuth(); }, [checkAuth]); // store action: stable identity, runs once
  useEffect(() => { if (isAuthenticated) navigate('/'); }, [isAuthenticated, navigate]);

  const handleEmergencyLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/auth/emergency-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Emergency access granted');
        await checkAuth();
        navigate('/');
      } else {
        toast.error(data.error || 'Emergency login failed');
      }
    } catch {
      toast.error('Connection failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface-primary flex items-center justify-center px-4">
      <div className="max-w-md w-full">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-4">
            <img src="/assets/logo.png" alt="CentralDispatch" className="h-12 w-12 rounded" />
          </div>
          <h1 className="text-3xl font-bold text-content-primary mb-2">CentralDispatch</h1>
          <p className="text-content-secondary">Multi-instance Traefik management</p>
        </div>

        {reasonMessage && (
          <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
            <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />
            <span>{reasonMessage}</span>
          </div>
        )}
        <div className="bg-surface-secondary rounded-xl p-8 border border-border">
          {!showEmergency ? (
            <>
              <h2 className="text-xl font-semibold text-content-primary mb-6 text-center">Sign in to continue</h2>
              <button onClick={login}
                className="w-full flex items-center justify-center px-6 py-3 bg-primary-600 hover:bg-primary-700 text-white font-medium rounded-lg transition-colors">
                <svg className="h-5 w-5 mr-3" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z" />
                </svg>
                Sign in with Keycloak
              </button>
              <div className="mt-6 text-center">
                <button onClick={() => setShowEmergency(true)}
                  className="text-xs text-content-muted hover:text-amber-400 transition-colors">
                  Emergency access (break glass)
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 mb-4">
                <ExclamationTriangleIcon className="h-5 w-5 text-amber-400" />
                <h2 className="text-lg font-semibold text-amber-400">Emergency Access</h2>
              </div>
              <p className="text-xs text-content-muted mb-4">
                Use only when SSO is unavailable. This access is logged and all administrators will be notified.
              </p>
              <form onSubmit={handleEmergencyLogin} className="space-y-4">
                <div>
                  <label className="block text-sm text-content-secondary mb-1">Email</label>
                  <input type="email" value={email} onChange={e => setEmail(e.target.value)} required
                    placeholder="emergency@centraldispatch.local"
                    className="w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-amber-500/50" />
                </div>
                <div>
                  <label className="block text-sm text-content-secondary mb-1">Password</label>
                  <input type="password" value={password} onChange={e => setPassword(e.target.value)} required
                    className="w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-amber-500/50" />
                </div>
                <button type="submit" disabled={loading}
                  className="w-full px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-medium rounded-lg transition-colors disabled:opacity-50">
                  {loading ? 'Signing in...' : 'Emergency Sign In'}
                </button>
              </form>
              <div className="mt-4 text-center">
                <button onClick={() => setShowEmergency(false)} className="text-xs text-content-muted hover:text-content-primary">
                  Back to SSO login
                </button>
              </div>
            </>
          )}
        </div>

        <div className="mt-8 text-center text-sm text-content-muted">
          <p>CentralDispatch v2.0</p>
        </div>
      </div>
    </div>
  );
}
