import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ServerStackIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { formatDate } from '../../utils/formatDate';
import DataViewActions from '../../components/DataView/DataViewActions';
import type { Backend } from '../../types/models';

interface Props {
  backend: Backend;
  onCheck?: (id: string) => void;
  isChecking?: boolean;
}

export default function BackendListItem({ backend: b, onCheck, isChecking }: Props) {
  const { t } = useTranslation(['backends', 'common', 'nav']);
  const navigate = useNavigate();
  const usageCount = b._count?.services || 0;

  return (
    <div
      onClick={() => navigate(`/backends/${b.id}`)}
      className={`bg-surface-secondary rounded-xl p-5 border transition-colors cursor-pointer hover:border-border-secondary flex items-center gap-4 ${
        b.reachable ? 'border-green-500/30' : 'border-red-500/30'
      }`}
    >
      {/* Icon */}
      <div className={`p-2.5 rounded-lg relative flex-shrink-0 ${b.reachable ? 'bg-green-500/20' : 'bg-red-500/20'}`}>
        <ServerStackIcon className={`h-5 w-5 ${b.reachable ? 'text-green-400' : 'text-red-400'}`} />
        <span className={`absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full border-2 border-surface-secondary ${b.reachable ? 'bg-green-400' : 'bg-red-400'}`} />
      </div>

      {/* Main info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-content-primary truncate">{b.name}</span>
          <span className="text-xs font-mono text-content-muted">{b.host}</span>
          {usageCount === 0 && (
            <span className="text-xs px-2 py-0.5 rounded bg-yellow-500/20 text-yellow-400">{t('backends:unused')}</span>
          )}
        </div>
        <div className="flex items-center gap-3 mt-1 text-xs text-content-muted">
          <span>{usageCount} {t('nav:services', 'services')}</span>
          <span>·</span>
          <span>{t('common:time.lastChecked')}: {b.lastCheckedAt ? formatDate(b.lastCheckedAt) : t('common:time.never')}</span>
          {b.tags && b.tags.length > 0 && (
            <>
              <span>·</span>
              {b.tags.map((tag) => (
                <span key={tag} className="px-1.5 py-0.5 rounded bg-surface-tertiary text-content-secondary">{tag}</span>
              ))}
            </>
          )}
        </div>
      </div>

      <DataViewActions
        detailTo={`/backends/${b.id}`}
        primaryAction={onCheck ? {
          label: t('backends:check', 'Check'),
          icon: ArrowPathIcon,
          onClick: () => onCheck(b.id),
          disabled: isChecking,
          spinning: isChecking,
        } : undefined}
      />
    </div>
  );
}
