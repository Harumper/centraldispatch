// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './stores/authStore';
import Layout from './components/Layout';
import { ConfirmProvider } from './components/ConfirmModal';
import Dashboard from './pages/Dashboard';

// Lazy-load Canvas (pulls in reactflow, ~200KB)
const Canvas = lazy(() => import('./pages/Canvas').then(m => ({ default: m.CanvasPage })));
const ClientPerimeter = eeLazy('delegation', 'ClientPerimeter'); // delegation: CLIENT accounts (Pro module)
const AgentPage = eeLazy('agent', 'AgentPage'); // backend certificate agents (Pro module)
import Domains from './pages/Domains';
import Containers from './pages/Containers';
import OvhCredentials from './pages/OvhCredentials';
import OvhCredentialDetail from './pages/ovhCredentials/OvhCredentialDetail';
import OvhCredentialNew from './pages/ovhCredentials/OvhCredentialNew';
import LegacyOvhRedirect from './pages/ovhCredentials/LegacyOvhRedirect';
import Settings from './pages/Settings';
import AccountPage from './pages/account/AccountPage';
import Services from './pages/Services';
import ServiceDetail from './pages/services/ServiceDetail';
import ServiceNew from './pages/services/ServiceNew';
import Backends from './pages/Backends';
import BackendDetail from './pages/backends/BackendDetail';
import BackendNew from './pages/backends/BackendNew';
import DomainDetail from './pages/domains/DomainDetail';
import DomainNew from './pages/domains/DomainNew';
import Certificates from './pages/certificates/Certificates';
import CertificateDetail from './pages/certificates/CertificateDetail';
import InstanceDetail from './pages/containers/InstanceDetail';
import ContainerNew from './pages/containers/ContainerNew';
import WafOverview from './pages/waf/WafOverview';
import WafDetail from './pages/waf/WafDetail';
import Login from './pages/Login';
import SetupWizard from './pages/setup/SetupWizard';
import SetupGate from './components/SetupGate';
import Documentation from './pages/Documentation';
import Notifications from './pages/Notifications';
import ChannelDetail from './pages/notifications/ChannelDetail';
import ChannelNew from './pages/notifications/ChannelNew';
import Users from './pages/Users';
import UserNew from './pages/users/UserNew';
import UserDetail from './pages/users/UserDetail';
import { eeLazy } from './eeModules';

interface ProtectedRouteProps {
  children: React.ReactNode;
}

function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { isAuthenticated, isLoading } = useAuthStore();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary-500"></div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" />;
  }

  return children;
}

const AUTH_RECHECK_INTERVAL_MS = 5 * 60_000;

function App() {
  useEffect(() => {
    const recheck = () => {
      if (document.visibilityState === 'visible') {
        useAuthStore.getState().checkAuth();
      }
    };
    document.addEventListener('visibilitychange', recheck);
    window.addEventListener('focus', recheck);
    const interval = window.setInterval(recheck, AUTH_RECHECK_INTERVAL_MS);
    return () => {
      document.removeEventListener('visibilitychange', recheck);
      window.removeEventListener('focus', recheck);
      window.clearInterval(interval);
    };
  }, []);

  return (
    <ConfirmProvider>
    <SetupGate>
    <Routes>
      {/* First-run onboarding: full page, outside the Layout, reachable only while setup is needed */}
      <Route path="/setup" element={<SetupWizard />} />
      <Route path="/login" element={<Login />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="canvas" element={<Suspense fallback={<div className="flex items-center justify-center h-full"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" /></div>}><Canvas /></Suspense>} />
        <Route path="domains" element={<Domains />} />
        <Route path="domains/new" element={<DomainNew />} />
        <Route path="domains/:id" element={<DomainDetail />} />
        <Route path="certificates" element={<Certificates />} />
        <Route path="certificates/:id" element={<CertificateDetail />} />
        <Route path="waf" element={<WafOverview />} />
        <Route path="waf/:instanceId" element={<WafDetail />} />
        <Route path="containers" element={<Containers />} />
        <Route path="containers/new" element={<ContainerNew />} />
        <Route path="containers/:id" element={<InstanceDetail />} />
        <Route path="services" element={<Services />} />
        <Route path="services/new" element={<ServiceNew />} />
        <Route path="services/:id" element={<ServiceDetail />} />
        <Route path="backends" element={<Backends />} />
        <Route path="backends/new" element={<BackendNew />} />
        <Route path="backends/:id" element={<BackendDetail />} />
        <Route path="agents/:id" element={<Suspense fallback={null}><AgentPage /></Suspense>} />
        {/* Settings refonte lot 5: the DNS credentials under Settings → Certificates; `/ovh[/…]` redirects there */}
        <Route path="ovh/*" element={<LegacyOvhRedirect />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="notifications/new" element={<ChannelNew />} />
        <Route path="notifications/:id" element={<ChannelDetail />} />
        <Route path="users" element={<Users />} />
        <Route path="users/new" element={<UserNew />} />
        <Route path="users/:id" element={<UserDetail />} />
        <Route path="settings" element={<Settings />} />
        <Route path="settings/:section" element={<Settings />} />
        <Route path="settings/certificates/dns-credentials" element={<OvhCredentials />} />
        <Route path="settings/certificates/dns-credentials/new" element={<OvhCredentialNew />} />
        <Route path="settings/certificates/dns-credentials/:id" element={<OvhCredentialDetail />} />
        <Route path="account" element={<AccountPage />} />
        <Route path="docs" element={<Documentation />} />
        <Route path="perimeter" element={<Suspense fallback={null}><ClientPerimeter /></Suspense>} />
      </Route>
    </Routes>
    </SetupGate>
    </ConfirmProvider>
  );
}

export default App;
