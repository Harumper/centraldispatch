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

// Tile IDENTITY colours (not a status): the theme-aware category tokens (canvasTheme.css), identical to the former palette in
// dark. Literal class strings — Tailwind only generates the classes it finds written out.
const colorMap: Record<string, { border: string; bg: string; text: string }> = {
  purple: { border: 'hover:border-cat-purple-border', bg: 'bg-cat-purple-badge', text: 'text-cat-purple-accent' },
  green: { border: 'hover:border-cat-green-border', bg: 'bg-cat-green-badge', text: 'text-cat-green-accent' },
  blue: { border: 'hover:border-cat-blue-border', bg: 'bg-cat-blue-badge', text: 'text-cat-blue-accent' },
  orange: { border: 'hover:border-cat-orange-border', bg: 'bg-cat-orange-badge', text: 'text-cat-orange-accent' },
  amber: { border: 'hover:border-cat-amber-border', bg: 'bg-cat-amber-badge', text: 'text-cat-amber-accent' },
  red: { border: 'hover:border-cat-red-border', bg: 'bg-cat-red-badge', text: 'text-cat-red-accent' },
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
