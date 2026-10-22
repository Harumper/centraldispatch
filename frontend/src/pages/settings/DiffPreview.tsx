// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import StatTiles from '../../components/settings/StatTiles';

interface DiffEntry {
  type: string;
  status: 'added' | 'removed' | 'modified' | 'unchanged';
  domain: string;
  current?: string;
  incoming?: string;
}

export interface DiffResult {
  summary: { added: number; removed: number; modified: number; unchanged: number };
  entries: DiffEntry[];
}

const COLORS = {
  added: 'text-success',
  removed: 'text-danger',
  modified: 'text-warning',
  unchanged: 'text-content-muted',
} as const;

const ICONS = { added: '+', removed: '−', modified: '~', unchanged: '=' } as const;

export default function DiffPreview({ diff, onClose }: { diff: DiffResult; onClose: () => void }) {
  const { t } = useTranslation(['settings']);
  const visible = diff.entries.filter(e => e.status !== 'unchanged');
  return (
    <div className="rounded-lg border border-border bg-surface-secondary p-4 space-y-4" data-testid="diff-preview">
      <h3 className="text-sm font-semibold text-content-primary">{t('settings:diff.title')}</h3>
      <StatTiles items={[
        { key: 'added', label: t('settings:diff.added'), value: diff.summary.added, tone: 'success' },
        { key: 'removed', label: t('settings:diff.removed'), value: diff.summary.removed, tone: 'danger' },
        { key: 'modified', label: t('settings:diff.modified'), value: diff.summary.modified, tone: 'warning' },
        { key: 'unchanged', label: t('settings:diff.unchanged'), value: diff.summary.unchanged },
      ]} />

      {visible.length === 0 ? (
        <p className="text-sm text-content-secondary">{t('settings:diff.none')}</p>
      ) : (
        <div className="space-y-1 max-h-80 overflow-y-auto font-mono text-xs">
          {visible.map((e, i) => (
            <div key={i} className={`flex items-start gap-2 ${COLORS[e.status]}`}>
              <span className="w-4">{ICONS[e.status]}</span>
              <span className="w-60 truncate">{e.domain}</span>
              {e.status === 'modified' ? (
                <span className="flex-1 truncate"><s className="opacity-60">{e.current}</s> → {e.incoming}</span>
              ) : (
                <span className="flex-1 truncate">{e.incoming || e.current}</span>
              )}
            </div>
          ))}
        </div>
      )}

      <button onClick={onClose} className="text-sm text-content-secondary hover:text-content-primary">
        {t('settings:diff.close')}
      </button>
    </div>
  );
}
