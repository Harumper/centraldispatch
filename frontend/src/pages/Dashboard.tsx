import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { systemApi, traefikApi } from '../services/api';
import type { TraefikInstance, AuditLog } from '../types/models';
import { instancePortsSummary } from '../lib/instancePorts';
import { formatTime } from '../utils/formatDate';
import LocalDnsTile from './dashboard/LocalDnsTile';
import {
  ServerStackIcon,
  GlobeAltIcon,
  ArrowPathIcon,
  DocumentTextIcon,
  Squares2X2Icon,
} from '@heroicons/react/24/outline';

interface StatsData {
  traefik?: {
    total: number;
    running: number;
  };
  domains?: {
    total: number;
  };
  routes?: number;
}

interface AuditLogsResponse {
  logs: AuditLog[];
}

interface StatCardProps {
  title: string;
  value: number;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  color: string;
  link?: string;
}

const colorMap: Record<string, { border: string; bg: string; text: string }> = {
  purple: { border: 'hover:border-purple-500', bg: 'bg-purple-500/20', text: 'text-purple-400' },
  green: { border: 'hover:border-green-500', bg: 'bg-green-500/20', text: 'text-green-400' },
  blue: { border: 'hover:border-blue-500', bg: 'bg-blue-500/20', text: 'text-blue-400' },
  orange: { border: 'hover:border-orange-500', bg: 'bg-orange-500/20', text: 'text-orange-400' },
};

function StatCard({ title, value, icon: Icon, color, link }: StatCardProps) {
  const c = colorMap[color] || colorMap.blue;
  const content = (
    <div className={`bg-surface-secondary rounded-xl p-6 border border-border ${c.border} transition-colors`}>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-content-secondary text-sm">{title}</p>
          <p className="text-3xl font-bold text-content-primary mt-1">{value}</p>
        </div>
        <div className={`p-3 ${c.bg} rounded-lg`}>
          <Icon className={`h-6 w-6 ${c.text}`} />
        </div>
      </div>
    </div>
  );

  if (link) {
    return <Link to={link}>{content}</Link>;
  }
  return content;
}

export default function Dashboard() {
  const { t } = useTranslation(['dashboard', 'common']);

  const { data: stats } = useQuery<StatsData>({
    queryKey: ['stats'],
    queryFn: () => systemApi.getStats().then((res) => res.data),
  });

  const { data: instances } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res) => res.data),
  });

  const { data: auditLogs } = useQuery<AuditLogsResponse>({
    queryKey: ['audit-logs'],
    queryFn: () => systemApi.getAuditLogs({ limit: 5 }).then((res) => res.data),
  });

  return (
    <div className="p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-content-primary">{t('dashboard:title')}</h1>
        <p className="text-content-secondary mt-1">{t('dashboard:subtitle')}</p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <StatCard
          title={t('dashboard:stats.instances')}
          value={stats?.traefik?.total || 0}
          icon={ServerStackIcon}
          color="purple"
          link="/containers"
        />
        <StatCard
          title={t('dashboard:stats.running')}
          value={stats?.traefik?.running || 0}
          icon={ArrowPathIcon}
          color="green"
        />
        <StatCard
          title={t('dashboard:stats.domains')}
          value={stats?.domains?.total || 0}
          icon={GlobeAltIcon}
          color="blue"
          link="/domains"
        />
        <StatCard
          title={t('dashboard:stats.routes')}
          value={stats?.routes || 0}
          icon={DocumentTextIcon}
          color="orange"
        />
      </div>

      {/* Split-DNS S5: only when at least one domain is resolved locally */}
      <LocalDnsTile />

      {/* Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <div className="bg-surface-secondary rounded-xl p-6 border border-border">
          <h2 className="text-lg font-semibold text-content-primary mb-4">{t('dashboard:quickActions.title')}</h2>
          <div className="space-y-3">
            <Link
              to="/canvas"
              className="flex items-center p-4 bg-surface-tertiary rounded-lg hover:bg-surface-tertiary transition-colors"
            >
              <Squares2X2Icon className="h-8 w-8 text-primary-400 mr-4" />
              <div>
                <p className="text-content-primary font-medium">{t('dashboard:quickActions.openCanvas')}</p>
                <p className="text-content-secondary text-sm">
                  {t('dashboard:quickActions.openCanvasDesc')}
                </p>
              </div>
            </Link>
            <Link
              to="/containers"
              className="flex items-center p-4 bg-surface-tertiary rounded-lg hover:bg-surface-tertiary transition-colors"
            >
              <ServerStackIcon className="h-8 w-8 text-purple-400 mr-4" />
              <div>
                <p className="text-content-primary font-medium">{t('dashboard:quickActions.addInstance')}</p>
                <p className="text-content-secondary text-sm">
                  {t('dashboard:quickActions.addInstanceDesc')}
                </p>
              </div>
            </Link>
            <Link
              to="/domains"
              className="flex items-center p-4 bg-surface-tertiary rounded-lg hover:bg-surface-tertiary transition-colors"
            >
              <GlobeAltIcon className="h-8 w-8 text-green-400 mr-4" />
              <div>
                <p className="text-content-primary font-medium">{t('dashboard:quickActions.addDomain')}</p>
                <p className="text-content-secondary text-sm">
                  {t('dashboard:quickActions.addDomainDesc')}
                </p>
              </div>
            </Link>
          </div>
        </div>

        {/* Recent Activity */}
        <div className="bg-surface-secondary rounded-xl p-6 border border-border">
          <h2 className="text-lg font-semibold text-content-primary mb-4">{t('dashboard:recentActivity.title')}</h2>
          <div className="space-y-3">
            {auditLogs?.logs?.length && auditLogs.logs.length > 0 ? (
              auditLogs.logs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between py-2 border-b border-border last:border-0"
                >
                  <div>
                    <p className="text-content-primary text-sm">
                      <span className="text-primary-400">{log.action}</span> {log.resourceType}
                    </p>
                    <p className="text-content-secondary text-xs">{log.resourceName}</p>
                  </div>
                  <span className="text-content-muted text-xs">
                    {formatTime(log.createdAt)}
                  </span>
                </div>
              ))
            ) : (
              <p className="text-content-secondary text-sm">{t('dashboard:recentActivity.noActivity')}</p>
            )}
          </div>
        </div>
      </div>

      {/* Traefik Instances Overview */}
      <div className="bg-surface-secondary rounded-xl p-6 border border-border">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-content-primary">{t('dashboard:instancesOverview.title')}</h2>
          <Link to="/containers" className="text-primary-400 hover:text-primary-300 text-sm">
            {t('dashboard:instancesOverview.viewAll')}
          </Link>
        </div>
        {instances && instances.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-left text-content-secondary text-sm border-b border-border">
                  <th className="pb-3">{t('dashboard:table.name')}</th>
                  <th className="pb-3">{t('dashboard:table.role')}</th>
                  <th className="pb-3">{t('dashboard:table.status')}</th>
                  <th className="pb-3">{t('dashboard:table.ports')}</th>
                  <th className="pb-3">{t('dashboard:table.domains')}</th>
                </tr>
              </thead>
              <tbody>
                {instances.slice(0, 5).map((instance) => (
                  <tr key={instance.id} className="border-b border-border/50">
                    <td className="py-3 text-content-primary">{instance.name}</td>
                    <td className="py-3">
                      <span
                        className={`text-xs px-2 py-1 rounded ${
                          instance.role === 'MASTER'
                            ? 'bg-purple-500/20 text-purple-300'
                            : 'bg-blue-500/20 text-blue-300'
                        }`}
                      >
                        {instance.role}
                      </span>
                    </td>
                    <td className="py-3">
                      <span
                        className={`flex items-center text-sm ${
                          instance.status === 'RUNNING'
                            ? 'text-green-400'
                            : instance.status === 'STOPPED'
                            ? 'text-red-400'
                            : 'text-content-secondary'
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full mr-2 ${
                            instance.status === 'RUNNING'
                              ? 'bg-green-400'
                              : instance.status === 'STOPPED'
                              ? 'bg-red-400'
                              : 'bg-content-secondary'
                          }`}
                        />
                        {instance.status}
                      </span>
                    </td>
                    <td className="py-3 text-content-secondary text-sm">
                      {instancePortsSummary(instance)}
                    </td>
                    <td className="py-3 text-content-secondary text-sm">
                      {instance.domains?.length || 0}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-content-secondary text-center py-8">
            {t('dashboard:instancesOverview.empty')}{' '}
            <Link to="/containers" className="text-primary-400 hover:underline">
              {t('dashboard:createOne')}
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
