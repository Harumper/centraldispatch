import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/authStore';
import { ServerStackIcon } from '@heroicons/react/24/solid';

export default function Login() {
  const { isAuthenticated, login, checkAuth } = useAuthStore();
  const navigate = useNavigate();

  useEffect(() => {
    checkAuth();
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/');
    }
  }, [isAuthenticated, navigate]);

  return (
    <div className="min-h-screen bg-surface-primary flex items-center justify-center px-4">
      <div className="max-w-md w-full">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-4">
            <div className="p-4 bg-primary-600 rounded-2xl">
              <ServerStackIcon className="h-12 w-12 text-content-primary" />
            </div>
          </div>
          <h1 className="text-3xl font-bold text-content-primary mb-2">Traefik Manager</h1>
          <p className="text-content-secondary">
            Multi-instance Traefik management with drag & drop
          </p>
        </div>

        <div className="bg-surface-secondary rounded-xl p-8 border border-border">
          <h2 className="text-xl font-semibold text-content-primary mb-6 text-center">
            Sign in to continue
          </h2>

          <button
            onClick={login}
            className="w-full flex items-center justify-center px-6 py-3 bg-primary-600 hover:bg-primary-700 text-content-primary font-medium rounded-lg transition-colors"
          >
            <svg
              className="h-5 w-5 mr-3"
              viewBox="0 0 24 24"
              fill="currentColor"
            >
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z" />
            </svg>
            Sign in with Keycloak
          </button>

          <div className="mt-6 text-center text-sm text-content-secondary">
            <p>Secure authentication powered by Keycloak</p>
          </div>
        </div>

        <div className="mt-8 text-center text-sm text-content-muted">
          <p>Traefik Manager v2.0</p>
          <p>Manage your reverse proxy infrastructure visually</p>
        </div>
      </div>
    </div>
  );
}
