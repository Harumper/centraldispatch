// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { Outlet, NavLink, Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../stores/authStore';
import { useTopologyEvents } from '../hooks/useTopologyEvents';
import TourController from '../onboarding/TourController';
import ErrorBoundary from './ErrorBoundary';
import SettingsSidebarNav from './SettingsSidebarNav';
import { isSettingsPath, rememberReturnPath } from '../lib/settingsReturn';
import { ACCOUNT_PATH } from '../lib/settingsSections';
import {
  HomeIcon,
  ServerStackIcon,
  GlobeAltIcon,
  Cog6ToothIcon,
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
  Bars3Icon,
  UserCircleIcon,
  XMarkIcon,
  CpuChipIcon,
} from '@heroicons/react/24/outline';
import { CLIENT_HOME, CLIENT_NAV_KEYS, isClientPath, SCOPED_HOME, SCOPED_NAV_KEYS, isScopedPath, agentsNavVisible } from '../lib/clientNav';
import { useFeatures } from '../hooks/useFeatures';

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
  { key: 'waf', href: '/waf', icon: ShieldCheckIcon },
  { key: 'services', href: '/services', icon: CubeIcon },
  { key: 'certificates', href: '/certificates', icon: LockClosedIcon },
  { key: 'backends', href: '/backends', icon: CircleStackIcon },
  { key: 'notifications', href: '/notifications', icon: BellIcon },
  { key: 'users', href: '/users', icon: UsersIcon },
  { key: 'agents', href: '/agents', icon: CpuChipIcon }, // Pro: agents + broker consumers — ADMIN, module on (agentsNavVisible)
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
  const features = useFeatures();
  const showAgents = agentsNavVisible(useAuthStore((s) => s.user?.role), features); // lot agent-2
  const { t } = useTranslation('nav');
  const { pathname, search } = useLocation();
  // Settings refonte lot 1: inside /settings the single sidebar shows the settings sections (contextual).
  const settingsMode = isSettingsPath(pathname) && !isClient && !isScoped;
  // Narrow screens: the sidebar is a drawer behind a hamburger, closed on every navigation.
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => { setNavOpen(false); }, [pathname]);
  // The settings' "back" returns to the last page visited outside them.
  useEffect(() => { if (!isSettingsPath(pathname)) rememberReturnPath(pathname + search); }, [pathname, search]);

  return (
    // h-dvh: the shell is bounded to the window, so <main> is THE scroller and a page can fill its height (DetailLayout `fill`)
    <div className="h-dvh bg-surface-primary flex">
      {/* Skip to content — visible only when focused via keyboard */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:bg-primary-600 focus:text-white focus:rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-400"
      >
        {t('common:skipToContent', 'Skip to content')}
      </a>

      {/* Narrow screens: the drawer's backdrop */}
      {navOpen && <div className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={() => setNavOpen(false)} aria-hidden="true" />}

      {/* Sidebar — sticky on wide screens, a drawer on narrow ones */}
      <aside id="main-sidebar" className={`fixed inset-y-0 left-0 z-40 w-64 bg-surface-secondary border-r border-border flex flex-col h-screen transition-transform md:sticky md:top-0 md:translate-x-0 ${navOpen ? 'translate-x-0' : '-translate-x-full'}`} aria-label={t('common:sidebarLabel', 'Main navigation')}>
        {/* Logo */}
        <div className="h-16 flex items-center px-6 border-b border-border">
          <img src="/assets/logo.png" alt="CentralDispatch" className="h-8 w-8 rounded" />
          <span className="ml-3 text-xl font-bold text-content-primary">{t('appName')}</span>
          <button type="button" onClick={() => setNavOpen(false)} className="ml-auto p-1 rounded-lg text-content-secondary hover:bg-surface-tertiary md:hidden" aria-label={t('closeMenu')}>
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation — the settings sections inside /settings, the main navigation elsewhere */}
        {settingsMode ? <SettingsSidebarNav /> : (
        <nav className="flex-1 px-4 py-3 space-y-0.5 overflow-y-auto">
          {navigation.filter((item) => (isClient ? CLIENT_NAV_KEYS.includes(item.key) : isScoped ? SCOPED_NAV_KEYS.includes(item.key) : item.key !== 'perimeter' && (item.key !== 'agents' || showAgents))).map((item) => (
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
        )}

        {/* User section */}
        <div className="p-4 border-t border-border">
          {/* Settings refonte lot 2: the user menu — the personal page (account, password, language, theme) */}
          <NavLink to={ACCOUNT_PATH} title={t('account')} aria-label={t('account')} data-testid="user-menu-account"
            className={({ isActive }: { isActive: boolean }) => `flex items-center mb-3 -mx-2 px-2 py-1.5 rounded-lg transition-colors ${isActive ? 'bg-surface-tertiary' : 'hover:bg-surface-tertiary'}`}>
            <div className="w-8 h-8 shrink-0 rounded-full bg-primary-600 flex items-center justify-center">
              <span className="text-content-primary text-sm font-medium">
                {user?.name?.charAt(0) || user?.email?.charAt(0) || 'U'}
              </span>
            </div>
            <div className="ml-3 min-w-0 flex-1">
              <p className="text-sm font-medium text-content-primary truncate">{user?.name || 'User'}</p>
              <p className="text-xs text-content-secondary truncate">{user?.email || ''}</p>
            </div>
            <UserCircleIcon className="h-5 w-5 shrink-0 text-content-muted" />
          </NavLink>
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
      <main id="main-content" className="flex-1 min-w-0 overflow-auto flex flex-col" tabIndex={-1}>
        {/* Narrow screens: the hamburger opening the sidebar drawer */}
        <div className="md:hidden sticky top-0 z-20 h-14 shrink-0 flex items-center gap-3 px-4 bg-surface-secondary border-b border-border">
          <button type="button" onClick={() => setNavOpen(true)} className="p-1 rounded-lg text-content-secondary hover:bg-surface-tertiary"
            aria-label={t('openMenu')} aria-controls="main-sidebar" aria-expanded={navOpen} data-testid="nav-hamburger">
            <Bars3Icon className="h-6 w-6" />
          </button>
          <span className="font-semibold text-content-primary">{t('appName')}</span>
        </div>
        <ErrorBoundary key={pathname}>
          {/* Delegation: a client's other pages would only collect 403s (cosmetic — the server enforces scope). */}
          {/* The page's box: the height left under the narrow-screen bar — a block, so pages lay out as before; longer ones overflow it and <main> scrolls */}
          <div className="flex-1 min-h-0" data-testid="page-box">
            {isClient && !isClientPath(pathname) ? <Navigate to={CLIENT_HOME} replace />
              : isScoped && !isScopedPath(pathname) ? <Navigate to={SCOPED_HOME} replace /> : <Outlet />}
          </div>
          {/* Guided tour: inert until started (wizard, dashboard offer or Settings replay). */}
          <TourController />
        </ErrorBoundary>
      </main>
    </div>
  );
}
