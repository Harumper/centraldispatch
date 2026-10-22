// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export type StatTone = 'neutral' | 'success' | 'warning' | 'danger';
/** `to`: the tile opens what it counts (e.g. the failing certificates). */
export interface StatTile { key: string; label: ReactNode; value: ReactNode; tone?: StatTone; detail?: ReactNode; to?: string }
const TONE: Record<StatTone, string> = { neutral: 'text-content-primary', success: 'text-success', warning: 'text-warning', danger: 'text-danger' };
const TILE = 'rounded-lg bg-surface-tertiary p-4';

/**
 * Settings socle — counters as tiles (Local zones, Overview): tokens only; while `loading`, a placeholder instead of a
 * silent « 0 » (a number is never guessed).
 */
export default function StatTiles({ items, loading }: { items: StatTile[]; loading?: boolean }) {
  return (
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(9rem,1fr))]">
      {items.map((s) => {
        const body = (
          <>
            <p className="text-xs text-content-muted">{s.label}</p>
            {loading
              ? <p className="mt-2 h-6 w-12 rounded bg-surface-secondary animate-pulse" aria-busy="true" data-testid={`stat-${s.key}-loading`} />
              : <p className={`mt-1 text-2xl font-semibold ${TONE[s.tone ?? 'neutral']}`}>{s.value}</p>}
            {!loading && s.detail && <p className="mt-0.5 text-xs text-content-secondary">{s.detail}</p>}
          </>
        );
        return s.to
          ? <Link key={s.key} to={s.to} className={`${TILE} block hover:bg-surface-tertiary/70`} data-testid={`stat-${s.key}`}>{body}</Link>
          : <div key={s.key} className={TILE} data-testid={`stat-${s.key}`}>{body}</div>;
      })}
    </div>
  );
}
