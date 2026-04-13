import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CloudIcon } from '@heroicons/react/24/outline';
import DataViewActions from '../../components/DataView/DataViewActions';
import { formatDate } from '../../utils/formatDate';
import type { OvhCredential } from '../../types/models';

interface OvhCredentialWithCount extends OvhCredential {
  _count?: { domains?: number };
}

export default function OvhListItem({ credential: c }: { credential: OvhCredentialWithCount }) {
  const { t } = useTranslation(['ovh', 'common']);
  const navigate = useNavigate();

  return (
    <div
      onClick={() => navigate(`/ovh/${c.id}`)}
      className={`bg-surface-secondary rounded-xl p-5 border transition-colors cursor-pointer hover:border-border-secondary flex items-center gap-4 ${
        c.isActive ? 'border-green-500/30' : 'border-red-500/30'
      }`}
    >
      <div className={`p-2.5 rounded-lg relative flex-shrink-0 ${c.isActive ? 'bg-green-500/20' : 'bg-red-500/20'}`}>
        <CloudIcon className={`h-5 w-5 ${c.isActive ? 'text-green-400' : 'text-red-400'}`} />
        <span className={`absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full border-2 border-surface-secondary ${c.isActive ? 'bg-green-400' : 'bg-red-400'}`} />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-content-primary truncate">{c.name}</span>
          <span className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary">{c.endpoint}</span>
          <span className={`text-xs px-2 py-0.5 rounded ${c.isActive ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
            {c.isActive ? t('common:status.active') : t('common:status.inactive')}
          </span>
        </div>
        <div className="flex items-center gap-3 mt-1 text-xs text-content-muted">
          <span>{c._count?.domains || 0} {t('ovh:domainsLinked')}</span>
          <span>·</span>
          <span>{t('common:time.lastUsed')}: {c.lastUsedAt ? formatDate(c.lastUsedAt) : t('common:never')}</span>
        </div>
      </div>

      <DataViewActions detailTo={`/ovh/${c.id}`} />
    </div>
  );
}
