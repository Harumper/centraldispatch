import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { GlobeAltIcon, ShieldCheckIcon, SignalIcon, LinkIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import DataViewActions from '../../components/DataView/DataViewActions';
import DataViewIcon from '../../components/DataView/DataViewIcon';
import type { DomainWithCounts } from './types';

const statusColors: Record<string, string> = {
  ACTIVE: 'bg-green-500/20 text-green-300',
  INACTIVE: 'bg-gray-500/20 text-gray-300',
  ERROR: 'bg-red-500/20 text-red-300',
  PENDING_SYNC: 'bg-yellow-500/20 text-yellow-300',
};

const providerColors: Record<string, string> = {
  OVH: 'bg-blue-500/20 text-blue-300',
  CLOUDFLARE: 'bg-orange-500/20 text-orange-300',
  MANUAL: 'bg-gray-500/20 text-gray-300',
  LOCAL: 'bg-purple-500/20 text-purple-300',
};

interface Props {
  domain: DomainWithCounts;
  onSync?: (id: string) => void;
}

export default function DomainListItem({ domain: d, onSync }: Props) {
  const { t } = useTranslation(['domains', 'common']);
  const navigate = useNavigate();
  const isActive = d.status === 'ACTIVE';

  return (
    <div
      onClick={() => navigate(`/domains/${d.id}`)}
      className={`bg-surface-secondary rounded-xl p-5 border transition-colors cursor-pointer hover:border-border-secondary flex items-center gap-4 ${
        isActive ? 'border-green-500/30' : 'border-border'
      }`}
    >
      <DataViewIcon
        icon={GlobeAltIcon}
        color={isActive ? 'text-green-400' : 'text-gray-400'}
        bg={isActive ? 'bg-green-500/20' : 'bg-gray-500/20'}
      />

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-content-primary">{d.name}</span>
          <span className={`text-xs px-2 py-0.5 rounded ${providerColors[d.provider] ?? ''}`}>{d.provider}</span>
          <span className={`text-xs px-2 py-0.5 rounded ${statusColors[d.status] ?? ''}`}>{d.status}</span>
          {d.certificateType && d.certificateType !== 'NONE' && (
            <span className="text-xs px-2 py-0.5 rounded bg-green-500/20 text-green-300 flex items-center gap-1">
              <ShieldCheckIcon className="h-3 w-3" />{d.certificateType === 'LETSENCRYPT' ? "LE" : d.certificateType}
            </span>
          )}
          {d.dynHost?.enabled && (
            <span className="text-xs px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 flex items-center gap-1">
              <SignalIcon className="h-3 w-3" />DynHost
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 mt-1 text-xs text-content-muted">
          {d.traefik && <span className="flex items-center gap-1"><LinkIcon className="h-3 w-3" />{d.traefik.name}</span>}
          <span>{d._count?.routes || 0} routes</span>
          <span>{d._count?.records || 0} DNS</span>
          {d.dynHost?.lastIp && <span className="text-cyan-400">IP: {d.dynHost.lastIp}</span>}
          {d.description && <><span>·</span><span className="truncate">{d.description}</span></>}
        </div>
      </div>

      <DataViewActions
        detailTo={`/domains/${d.id}`}
        primaryAction={onSync && d.provider === 'OVH' && d.ovhCredentialId ? {
          label: t('domains:sync', 'Sync'),
          icon: ArrowPathIcon,
          onClick: () => onSync(d.id),
        } : undefined}
      />
    </div>
  );
}
