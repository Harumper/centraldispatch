// SPDX-License-Identifier: AGPL-3.0-or-later
import { Outlet, NavLink, Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../stores/authStore';
import { useTopologyEvents } from '../hooks/useTopologyEvents';
import TourController from '../onboarding/TourController';
import ErrorBoundary from './ErrorBoundary';
import {
  HomeIcon,
  ServerStackIcon,
  GlobeAltIcon,
  Cog6ToothIcon,
  CloudIcon,
  Squares2X2Icon,
  ArrowRightOnRectangleIcon,
  CubeIcon,
  BookOpenIcon,
  BellIcon,
  UsersIcon,
  CircleStackIcon,
  ShieldCheckIcon,
  BuildingStorefrontIcon,
  LockClosedIcon,
} from '@heroicons/react/24/outline';
import { CLIENT_HOME, CLIENT_NAV_KEYS, isClientPath, SCOPED_HOME, SCOPED_NAV_KEYS, isScopedPath } from '../lib/clientNav';

interface NavItem {
  key: string;
  href: string;
  icon: React.ForwardRefExoticComponent<
    React.PropsWithoutRef<React.SVGProps<SVGSVGElement>> & {
      title?: string;
      titleId?: string;
    } & React.RefAttributes<SVGSVGElement>
  >;
}

const navigation: NavItem[] = [
  { key: 'dashboard', href: '/', icon: HomeIcon },
  { key: 'canvas', href: '/canvas', icon: Squares2X2Icon },
  { key: 'containers', href: '/containers', icon: ServerStackIcon },
  { key: 'domains', href: '/domains', icon: GlobeAltIcon },
  { key: 'certificates', href: '/certificates', icon: LockClosedIcon },
  { key: 'waf', href: '/waf', icon: ShieldCheckIcon },
  { key: 'services', href: '/services', icon: CubeIcon },
  { key: 'backends', href: '/backends', icon: CircleStackIcon },
  { key: 'ovhCredentials', href: '/ovh', icon: CloudIcon },
  { key: 'notifications', href: '/notifications', icon: BellIcon },
  { key: 'users', href: '/users', icon: UsersIcon },
  { key: 'settings', href: '/settings', icon: Cog6ToothIcon },
  { key: 'documentation', href: '/docs', icon: BookOpenIcon },
  { key: 'perimeter', href: '/perimeter', icon: BuildingStorefrontIcon }, // delegation: CLIENT accounts only
];

export default function Layout() {
  const { user, logout } = useAuthStore();
  // SSE Lot 2: one topology stream per tab; every page under the layout refetches on change.
  const isClient = useAuthStore((s) => s.user?.role === 'CLIENT');
  const isScoped = useAuthStore((s) => !!s.user?.scoped && s.user?.role !== 'CLIENT');
  useTopologyEvents(!isClient && !isScoped); // the topology stream is not open to client / scoped accounts
  const { t } = useTranslation('nav');
  const { pathname } = useLocation();

  return (
    <div className="min-h-screen bg-surface-primary flex">
      {/* Skip to content — visible only when focused via keyboard */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:bg-primary-600 focus:text-white focus:rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-400"
      >
        {t('common:skipToContent', 'Skip to content')}
      </a>

      {/* Sidebar */}
      <aside className="w-64 bg-surface-secondary border-r border-border flex flex-col h-screen sticky top-0" aria-label={t('common:sidebarLabel', 'Main navigation')}>
        {/* Logo */}
        <div className="h-16 flex items-center px-6 border-b border-border">
          <img src="/assets/logo.png" alt="CentralDispatch" className="h-8 w-8 rounded" />
          <span className="ml-3 text-xl font-bold text-content-primary">{t('appName')}</span>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-4 py-3 space-y-0.5 overflow-y-auto">
          {navigation.filter((item) => (isClient ? CLIENT_NAV_KEYS.includes(item.key) : isScoped ? SCOPED_NAV_KEYS.includes(item.key) : item.key !== 'perimeter')).map((item) => (
            <NavLink
              key={item.key}
              to={item.href}
              data-tour={`nav-${item.key}`}
              end={item.href === '/'}
              className={({ isActive }: { isActive: boolean }) =>
                `flex items-center px-4 py-2 rounded-lg transition-colors ${
                  isActive
                    ? 'bg-primary-600 text-content-primary'
                    : 'text-content-secondary hover:bg-surface-tertiary hover:text-content-primary'
                }`
              }
            >
              <item.icon className="h-5 w-5 mr-3" />
              {t(item.key)}
            </NavLink>
          ))}
        </nav>

        {/* User section */}
        <div className="p-4 border-t border-border">
          <div className="flex items-center mb-3">
            <div className="w-8 h-8 rounded-full bg-primary-600 flex items-center justify-center">
              <span className="text-content-primary text-sm font-medium">
                {user?.name?.charAt(0) || user?.email?.charAt(0) || 'U'}
              </span>
            </div>
            <div className="ml-3">
              <p className="text-sm font-medium text-content-primary">{user?.name || 'User'}</p>
              <p className="text-xs text-content-secondary">{user?.email || ''}</p>
            </div>
          </div>
          <button
            onClick={logout}
            className="flex items-center w-full px-4 py-2 text-sm text-content-secondary hover:bg-surface-tertiary rounded-lg transition-colors"
          >
            <ArrowRightOnRectangleIcon className="h-5 w-5 mr-3" />
            {t('logout')}
          </button>
        </div>
      </aside>

      {/* Main content — ErrorBoundary keyed on pathname so navigating
          to a different page resets the boundary automatically. */}
      <main id="main-content" className="flex-1 overflow-auto" tabIndex={-1}>
        <ErrorBoundary key={pathname}>
          {/* Delegation: a client's other pages would only collect 403s (cosmetic — the server enforces scope). */}
          {isClient && !isClientPath(pathname) ? <Navigate to={CLIENT_HOME} replace />
            : isScoped && !isScopedPath(pathname) ? <Navigate to={SCOPED_HOME} replace /> : <Outlet />}
          {/* Guided tour: inert until started (wizard, dashboard offer or Settings replay). */}
          <TourController />
        </ErrorBoundary>
      </main>
    </div>
  );
}
