import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CloudIcon } from '@heroicons/react/24/outline';
import { formatDate } from '../../utils/formatDate';
import type { OvhCredential } from '../../types/models';

interface OvhCredentialWithCount extends OvhCredential {
  _count?: { domains?: number };
}

export default function OvhGridItem({ credential: c }: { credential: OvhCredentialWithCount }) {
  const { t } = useTranslation(['ovh', 'common']);
  const navigate = useNavigate();

  return (
    <div
      onClick={() => navigate(`/ovh/${c.id}`)}
      className={`bg-surface-secondary rounded-xl p-5 border transition-colors cursor-pointer hover:border-border-secondary ${
        c.isActive ? 'border-green-500/30' : 'border-red-500/30'
      }`}
    >
      <div className="flex items-center gap-3 mb-3">
        <div className={`p-2 rounded-lg relative ${c.isActive ? 'bg-green-500/20' : 'bg-red-500/20'}`}>
          <CloudIcon className={`h-5 w-5 ${c.isActive ? 'text-green-400' : 'text-red-400'}`} />
          <span className={`absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-surface-secondary ${c.isActive ? 'bg-green-400' : 'bg-red-400'}`} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-content-primary truncate">{c.name}</p>
          <p className="text-xs text-content-muted">{c.endpoint}</p>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-content-muted">
        <span>{c._count?.domains || 0} {t('ovh:domainsLinked')}</span>
        <span>{c.lastUsedAt ? formatDate(c.lastUsedAt) : t('common:never')}</span>
      </div>
    </div>
  );
}
