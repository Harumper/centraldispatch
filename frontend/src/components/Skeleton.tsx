/**
 * Loading-state placeholders. The base `Skeleton` is a single grey block;
 * the others compose it into the recurring shapes used by the app
 * (cards, tables, page headers).
 */

interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = '' }: SkeletonProps) {
  return <div className={`animate-pulse bg-surface-tertiary rounded ${className}`} />;
}

/**
 * A card-shaped placeholder that mirrors the layout of BackendCard,
 * ServiceCard, OvhCredential card etc. (icon block + title + meta).
 */
export function SkeletonCard() {
  return (
    <div className="bg-surface-secondary rounded-xl p-6 border border-border">
      <div className="flex items-start gap-4 mb-4">
        <Skeleton className="h-12 w-12 rounded-lg flex-shrink-0" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-4">
        <div className="space-y-1.5"><Skeleton className="h-3 w-12" /><Skeleton className="h-4 w-8" /></div>
        <div className="space-y-1.5"><Skeleton className="h-3 w-12" /><Skeleton className="h-4 w-10" /></div>
        <div className="space-y-1.5"><Skeleton className="h-3 w-12" /><Skeleton className="h-4 w-12" /></div>
      </div>
    </div>
  );
}

/**
 * A grid of N skeleton cards, matching the typical 3-column responsive grid.
 */
export function SkeletonCardGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }).map((_, i) => <SkeletonCard key={i} />)}
    </div>
  );
}

/**
 * A skeleton table with `rows` body rows and `columns` columns.
 */
export function SkeletonTable({ rows = 5, columns = 4 }: { rows?: number; columns?: number }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <div className="bg-surface-tertiary px-4 py-3 grid gap-4" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
        {Array.from({ length: columns }).map((_, i) => <Skeleton key={i} className="h-3 w-20" />)}
      </div>
      <div className="bg-surface-secondary divide-y divide-border">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="px-4 py-3 grid gap-4" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
            {Array.from({ length: columns }).map((_, c) => <Skeleton key={c} className="h-4 w-3/4" />)}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * A skeleton for the header of a detail page (icon, title, badges, action).
 */
export function SkeletonDetailHeader() {
  return (
    <div className="flex items-center justify-between mb-8">
      <div className="flex items-center gap-4">
        <Skeleton className="h-16 w-16 rounded-xl" />
        <div className="space-y-2">
          <Skeleton className="h-7 w-48" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-20 rounded-full" />
            <Skeleton className="h-4 w-24 rounded-full" />
          </div>
        </div>
      </div>
      <Skeleton className="h-10 w-32 rounded-lg" />
    </div>
  );
}
