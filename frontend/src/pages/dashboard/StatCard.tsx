// SPDX-License-Identifier: AGPL-3.0-or-later
import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

interface StatCardProps {
  title: string;
  value: number;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  color: string;
  link?: string;
  /** Small secondary line under the value (e.g. a breakdown). */
  hint?: ReactNode;
}

const colorMap: Record<string, { border: string; bg: string; text: string }> = {
  purple: { border: 'hover:border-purple-500', bg: 'bg-purple-500/20', text: 'text-purple-400' },
  green: { border: 'hover:border-green-500', bg: 'bg-green-500/20', text: 'text-green-400' },
  blue: { border: 'hover:border-blue-500', bg: 'bg-blue-500/20', text: 'text-blue-400' },
  orange: { border: 'hover:border-orange-500', bg: 'bg-orange-500/20', text: 'text-orange-400' },
  amber: { border: 'hover:border-amber-500', bg: 'bg-amber-500/20', text: 'text-amber-400' },
  red: { border: 'hover:border-red-500', bg: 'bg-red-500/20', text: 'text-red-400' },
};

/**
 * One stat tile. Equal heights (C2-fix): the grid stretches every cell, but a tile
 * wrapped in a <Link> only showed its natural height while a bare tile stretched
 * with its content glued to the top. Both variants now fill the cell (h-full) and
 * center their content vertically, so a hint on one tile lifts the whole row evenly.
 */
export default function StatCard({ title, value, icon: Icon, color, link, hint }: StatCardProps) {
  const c = colorMap[color] || colorMap.blue;
  const content = (
    <div data-testid="stat-card" className={`h-full bg-surface-secondary rounded-xl p-6 border border-border ${c.border} transition-colors`}>
      <div className="h-full flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-content-secondary text-sm">{title}</p>
          <p className="text-3xl font-bold text-content-primary mt-1">{value}</p>
          {hint && <p className="text-xs text-content-muted mt-1">{hint}</p>}
        </div>
        <div className={`p-3 ${c.bg} rounded-lg flex-shrink-0`}>
          <Icon className={`h-6 w-6 ${c.text}`} />
        </div>
      </div>
    </div>
  );

  if (link) {
    return <Link to={link} className="block h-full">{content}</Link>;
  }
  return content;
}
