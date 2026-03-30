import { useConfirm } from '../../components/ConfirmModal';
import {
  TrashIcon,
  CogIcon,
  ArrowPathIcon,
  GlobeAltIcon,
  LinkIcon,
  ShieldCheckIcon,
  SignalIcon,
} from '@heroicons/react/24/outline';
import type { Domain, DomainProvider, DomainStatus, CertificateType } from '../../types/models';

export interface DomainWithCounts extends Domain {
  _count?: { routes?: number; records?: number };
}

const statusColors: Record<DomainStatus, string> = {
  ACTIVE: 'bg-green-500/20 text-green-300',
  INACTIVE: 'bg-gray-500/20 text-gray-300',
  ERROR: 'bg-red-500/20 text-red-300',
  PENDING_SYNC: 'bg-yellow-500/20 text-yellow-300',
};

const providerLabels: Record<DomainProvider, { label: string; color: string }> = {
  OVH: { label: 'OVH', color: 'bg-blue-500/20 text-blue-300' },
  CLOUDFLARE: { label: 'Cloudflare', color: 'bg-orange-500/20 text-orange-300' },
  MANUAL: { label: 'Manual', color: 'bg-gray-500/20 text-gray-300' },
  LOCAL: { label: 'Local', color: 'bg-purple-500/20 text-purple-300' },
};

const certTypeLabels: Record<CertificateType, { label: string; color: string }> = {
  LETSENCRYPT: { label: "Let's Encrypt", color: 'bg-green-500/20 text-green-300' },
  MKCERT: { label: 'mkcert', color: 'bg-purple-500/20 text-purple-300' },
  MANUAL: { label: 'Manual', color: 'bg-gray-500/20 text-gray-300' },
  NONE: { label: 'None', color: 'bg-red-500/20 text-red-300' },
};

interface DomainCardProps {
  domain: DomainWithCounts;
  onEdit: (domain: DomainWithCounts) => void;
  onDelete: (id: string) => void;
  onSync: (id: string) => void;
}

export default function DomainCard({ domain, onEdit, onDelete, onSync }: DomainCardProps) {
  const confirm = useConfirm();
  return (
    <div className="bg-gray-800 rounded-xl p-6 border border-gray-700">
      <div className="flex items-start justify-between">
        <div className="flex items-start">
          <div className="p-3 bg-green-500/20 rounded-lg mr-4">
            <GlobeAltIcon className="h-6 w-6 text-green-400" />
          </div>
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h3 className="text-lg font-semibold text-white">{domain.name}</h3>
              <span className={`text-xs px-2 py-1 rounded ${providerLabels[domain.provider]?.color}`}>
                {providerLabels[domain.provider]?.label}
              </span>
              <span className={`text-xs px-2 py-1 rounded ${statusColors[domain.status]}`}>
                {domain.status}
              </span>
              {domain.certificateType && (
                <span
                  className={`text-xs px-2 py-1 rounded flex items-center gap-1 ${certTypeLabels[domain.certificateType]?.color}`}
                >
                  <ShieldCheckIcon className="h-3 w-3" />
                  {certTypeLabels[domain.certificateType]?.label}
                </span>
              )}
              {domain.dynHost?.enabled && (
                <span className="text-xs px-2 py-1 rounded bg-cyan-500/20 text-cyan-300 flex items-center gap-1">
                  <SignalIcon className="h-3 w-3" />
                  DynHost
                </span>
              )}
            </div>
            {domain.description && (
              <p className="text-gray-400 text-sm mt-1">{domain.description}</p>
            )}
            <div className="flex gap-4 mt-2 text-sm text-gray-400 flex-wrap">
              {domain.traefik && (
                <span className="flex items-center">
                  <LinkIcon className="h-4 w-4 mr-1" />
                  {domain.traefik.name}
                </span>
              )}
              <span>{domain._count?.routes || 0} routes</span>
              <span>{domain._count?.records || 0} DNS records</span>
              {domain.dynHost?.lastIp && (
                <span className="text-cyan-400">Last IP: {domain.dynHost.lastIp}</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {domain.provider === 'OVH' && domain.ovhCredentialId && (
            <button
              onClick={() => onSync(domain.id)}
              className="p-2 text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors"
              title="Sync with OVH"
            >
              <ArrowPathIcon className="h-5 w-5" />
            </button>
          )}
          <button
            onClick={() => onEdit(domain)}
            className="p-2 text-gray-400 hover:bg-gray-700 rounded-lg transition-colors"
            title="Edit"
          >
            <CogIcon className="h-5 w-5" />
          </button>
          <button
            onClick={async () => {
              if (await confirm({ title: 'Delete domain', message: `Delete "${domain.name}"? All routes and DNS records will be deleted.`, confirmLabel: 'Delete', variant: 'danger' }))
                onDelete(domain.id);
            }}
            className="p-2 text-red-400 hover:bg-red-500/20 rounded-lg transition-colors"
            title="Delete"
          >
            <TrashIcon className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
