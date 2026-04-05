import { Outlet, NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../stores/authStore';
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
  KeyIcon,
  BellIcon,
  UsersIcon,
} from '@heroicons/react/24/outline';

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
  { key: 'services', href: '/services', icon: CubeIcon },
  { key: 'ovhCredentials', href: '/ovh', icon: CloudIcon },
  { key: 'apiKeys', href: '/api-keys', icon: KeyIcon },
  { key: 'notifications', href: '/notifications', icon: BellIcon },
  { key: 'users', href: '/users', icon: UsersIcon },
  { key: 'settings', href: '/settings', icon: Cog6ToothIcon },
  { key: 'documentation', href: '/docs', icon: BookOpenIcon },
];

export default function Layout() {
  const { user, logout } = useAuthStore();
  const { t } = useTranslation('nav');

  return (
    <div className="min-h-screen bg-gray-900 flex">
      {/* Sidebar */}
      <aside className="w-64 bg-gray-800 border-r border-gray-700 flex flex-col">
        {/* Logo */}
        <div className="h-16 flex items-center px-6 border-b border-gray-700">
          <ServerStackIcon className="h-8 w-8 text-primary-500" />
          <span className="ml-3 text-xl font-bold text-white">{t('appName')}</span>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-4 py-4 space-y-1">
          {navigation.map((item) => (
            <NavLink
              key={item.key}
              to={item.href}
              end={item.href === '/'}
              className={({ isActive }: { isActive: boolean }) =>
                `flex items-center px-4 py-3 rounded-lg transition-colors ${
                  isActive
                    ? 'bg-primary-600 text-white'
                    : 'text-gray-300 hover:bg-gray-700 hover:text-white'
                }`
              }
            >
              <item.icon className="h-5 w-5 mr-3" />
              {t(item.key)}
            </NavLink>
          ))}
        </nav>

        {/* User section */}
        <div className="p-4 border-t border-gray-700">
          <div className="flex items-center mb-3">
            <div className="w-8 h-8 rounded-full bg-primary-600 flex items-center justify-center">
              <span className="text-white text-sm font-medium">
                {user?.name?.charAt(0) || user?.email?.charAt(0) || 'U'}
              </span>
            </div>
            <div className="ml-3">
              <p className="text-sm font-medium text-white">{user?.name || 'User'}</p>
              <p className="text-xs text-gray-400">{user?.email || ''}</p>
            </div>
          </div>
          <button
            onClick={logout}
            className="flex items-center w-full px-4 py-2 text-sm text-gray-300 hover:bg-gray-700 rounded-lg transition-colors"
          >
            <ArrowRightOnRectangleIcon className="h-5 w-5 mr-3" />
            {t('logout')}
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}
