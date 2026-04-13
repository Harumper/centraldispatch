import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ServerStackIcon } from '@heroicons/react/24/outline';
import type { Backend } from '../../types/models';

export default function BackendGridItem({ backend: b }: { backend: Backend }) {
  const { t } = useTranslation(['backends', 'nav']);
  const navigate = useNavigate();
  const usageCount = b._count?.services || 0;

  return (
    <div
      onClick={() => navigate(`/backends/${b.id}`)}
      className={`bg-surface-secondary rounded-xl p-5 border transition-colors cursor-pointer hover:border-border-secondary ${
        b.reachable ? 'border-green-500/30' : 'border-red-500/30'
      }`}
    >
      <div className="flex items-center gap-3 mb-3">
        <div className={`p-2 rounded-lg relative ${b.reachable ? 'bg-green-500/20' : 'bg-red-500/20'}`}>
          <ServerStackIcon className={`h-5 w-5 ${b.reachable ? 'text-green-400' : 'text-red-400'}`} />
          <span className={`absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-surface-secondary ${b.reachable ? 'bg-green-400' : 'bg-red-400'}`} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-content-primary truncate">{b.name}</p>
          <p className="text-xs font-mono text-content-muted truncate">{b.host}</p>
        </div>
      </div>

      {b.tags && b.tags.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-3">
          {b.tags.slice(0, 3).map((tag) => (
            <span key={tag} className="text-xs px-1.5 py-0.5 rounded bg-surface-tertiary text-content-secondary">{tag}</span>
          ))}
          {b.tags.length > 3 && <span className="text-xs text-content-muted">+{b.tags.length - 3}</span>}
        </div>
      )}

      <div className="flex items-center justify-between text-xs text-content-muted">
        <span>{usageCount} {t('nav:services', 'services')}</span>
        {usageCount === 0 && (
          <span className="px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-400">{t('backends:unused')}</span>
        )}
      </div>
    </div>
  );
}
