// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Loading-state placeholders. The base `Skeleton` is a single grey block;
 * `SkeletonCard` composes it into a card shape used by DataView.
 */

interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = '' }: SkeletonProps) {
  return <div className={`animate-pulse bg-surface-tertiary rounded ${className}`} />;
}

/**
 * A card-shaped placeholder (icon block + title + meta).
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
