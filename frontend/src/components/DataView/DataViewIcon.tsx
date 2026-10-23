// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Standardised icon box used by all list/grid items.
 * Ensures every row has the exact same icon size and padding.
 */

interface DataViewIconProps {
  icon: React.ComponentType<{ className?: string }>;
  color?: string;        // e.g. 'text-success'
  bg?: string;           // e.g. 'bg-success-bg'
  statusDot?: StatusDotColor | null;
}

export type StatusDotColor = 'green' | 'red' | 'yellow' | 'gray';

const dotColors: Record<StatusDotColor, string> = {
  green: 'bg-success',
  red: 'bg-danger',
  yellow: 'bg-warning',
  gray: 'bg-content-secondary',
};

export default function DataViewIcon({ icon: Icon, color = 'text-content-secondary', bg = 'bg-surface-tertiary', statusDot }: DataViewIconProps) {
  return (
    <div className={`p-2.5 rounded-lg relative flex-shrink-0 ${bg}`}>
      <Icon className={`h-5 w-5 ${color}`} />
      {statusDot && (
        <span className={`absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full border-2 border-surface-secondary ${dotColors[statusDot]}`} />
      )}
    </div>
  );
}
