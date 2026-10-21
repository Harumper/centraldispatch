// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Shared wrapper for every list-view row. Guarantees identical padding,
 * border radius, icon size, gap, font sizes across all pages.
 */
import { Link } from 'react-router-dom';
import DataViewIcon, { type StatusDotColor } from './DataViewIcon';
import DataViewActions from './DataViewActions';

interface Badge {
  label: string;
  className: string;
  icon?: React.ComponentType<{ className?: string }>;
}

interface Action {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  onClick: () => void;
  disabled?: boolean;
  spinning?: boolean;
}

interface DataViewListItemProps {
  /** Navigation target */
  onClick: () => void;

  /** Icon box */
  icon: React.ComponentType<{ className?: string }>;
  iconColor?: string;
  iconBg?: string;
  statusDot?: StatusDotColor | null;

  /** Left border accent color (e.g. 'border-success-border') */
  borderColor?: string;
  /** Native tooltip on the row (e.g. health reasons) */
  tooltip?: string;

  /** Title line */
  title: string;
  /** Optional: the title is a real link there (keyboard access) — the card's click still opens it too. */
  titleTo?: string;
  badges?: Badge[];
  /** Interactive element after the badges (e.g. the services' TLS posture badge). */
  titleExtra?: React.ReactNode;

  /** Second line — array of text segments joined by · */
  meta?: (string | React.ReactNode)[];

  /** Tags (small pills below meta) */
  tags?: string[];

  /** Actions */
  detailTo: string;
  primaryAction?: Action;
  menuActions?: Action[];
}

export default function DataViewListItem({
  onClick, icon, iconColor, iconBg, statusDot, borderColor, tooltip,
  title, titleTo, badges, titleExtra, meta, tags,
  detailTo, primaryAction, menuActions,
}: DataViewListItemProps) {
  return (
    <div
      onClick={onClick}
      title={tooltip}
      className={`bg-surface-secondary rounded-xl p-5 border transition-colors cursor-pointer hover:border-border-secondary flex items-center gap-4 ${borderColor ?? 'border-border'}`}
    >
      <DataViewIcon icon={icon} color={iconColor} bg={iconBg} statusDot={statusDot} />

      <div className="flex-1 min-w-0">
        {/* Title + badges */}
        <div className="flex items-center gap-2 flex-wrap">
          {titleTo
            ? <Link to={titleTo} onClick={(e) => e.stopPropagation()} className="font-semibold text-content-primary hover:text-link truncate">{title}</Link>
            : <span className="font-semibold text-content-primary truncate">{title}</span>}
          {badges?.map((b) => (
            <span key={b.label} className={`text-xs px-2 py-0.5 rounded ${b.className} ${b.icon ? 'inline-flex items-center gap-1' : ''}`}>
              {b.icon && <b.icon className="h-3 w-3" />}
              {b.label}
            </span>
          ))}
          {titleExtra}
        </div>

        {/* Meta line */}
        {meta && meta.length > 0 && (
          <div className="flex items-center gap-3 mt-1 text-xs text-content-muted">
            {meta.map((item, i) => (
              <span key={i}>{item}</span>
            ))}
          </div>
        )}

        {/* Tags */}
        {tags && tags.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1.5">
            {tags.slice(0, 4).map((tag) => (
              <span key={tag} className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary">{tag}</span>
            ))}
            {tags.length > 4 && <span className="text-xs text-content-muted">+{tags.length - 4}</span>}
          </div>
        )}
      </div>

      <DataViewActions detailTo={detailTo} primaryAction={primaryAction} menuActions={menuActions} />
    </div>
  );
}
