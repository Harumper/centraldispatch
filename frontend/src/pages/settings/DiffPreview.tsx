// SPDX-License-Identifier: AGPL-3.0-or-later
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
  added: 'text-green-400',
  removed: 'text-red-400',
  modified: 'text-yellow-400',
  unchanged: 'text-content-muted',
} as const;

const ICONS = { added: '+', removed: '−', modified: '~', unchanged: '=' } as const;

export default function DiffPreview({ diff, onClose }: { diff: DiffResult; onClose: () => void }) {
  const visible = diff.entries.filter(e => e.status !== 'unchanged');
  return (
    <div className="bg-surface-tertiary/50 rounded-lg p-4 border border-border-secondary">
      <h3 className="text-content-primary font-medium mb-3">Diff vs current state</h3>
      <div className="grid grid-cols-4 gap-3 mb-4">
        <Stat label="Added" value={diff.summary.added} color="text-green-400" />
        <Stat label="Removed" value={diff.summary.removed} color="text-red-400" />
        <Stat label="Modified" value={diff.summary.modified} color="text-yellow-400" />
        <Stat label="Unchanged" value={diff.summary.unchanged} color="text-content-muted" />
      </div>

      {visible.length === 0 ? (
        <p className="text-sm text-content-secondary">No differences.</p>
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

      <button onClick={onClose} className="mt-3 text-sm text-content-secondary hover:text-content-primary">
        Close diff
      </button>
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="bg-surface-tertiary rounded p-3 text-center">
      <div className={`text-2xl font-bold ${color}`}>{value}</div>
      <div className="text-xs text-content-secondary">{label}</div>
    </div>
  );
}
