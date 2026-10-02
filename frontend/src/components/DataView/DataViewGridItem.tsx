// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Shared wrapper for every grid-view card. Guarantees identical padding,
 * border radius, icon size, gap across all pages.
 */
import DataViewIcon, { type StatusDotColor } from './DataViewIcon';

interface Badge {
  label: string;
  className: string;
  icon?: React.ComponentType<{ className?: string }>;
}

interface DataViewGridItemProps {
  onClick: () => void;

  icon: React.ComponentType<{ className?: string }>;
  iconColor?: string;
  iconBg?: string;
  statusDot?: StatusDotColor | null;
  borderColor?: string;
  /** Native tooltip on the card (e.g. health reasons) */
  tooltip?: string;

  title: string;
  subtitle?: string;

  badges?: Badge[];
  tags?: string[];

  /** Bottom line — left and right text */
  footerLeft?: string;
  footerRight?: string;
}

export default function DataViewGridItem({
  onClick, icon, iconColor, iconBg, statusDot, borderColor, tooltip,
  title, subtitle, badges, tags, footerLeft, footerRight,
}: DataViewGridItemProps) {
  return (
    <div
      onClick={onClick}
      title={tooltip}
      className={`bg-surface-secondary rounded-xl p-5 border transition-colors cursor-pointer hover:border-border-secondary ${borderColor ?? 'border-border'}`}
    >
      {/* Header: icon + title */}
      <div className="flex items-center gap-4 mb-3">
        <DataViewIcon icon={icon} color={iconColor} bg={iconBg} statusDot={statusDot} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-content-primary truncate">{title}</p>
          {subtitle && <p className="text-xs text-content-muted truncate">{subtitle}</p>}
        </div>
      </div>

      {/* Badges */}
      {badges && badges.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-3">
          {badges.map((b) => (
            <span key={b.label} className={`text-xs px-2 py-0.5 rounded ${b.className} ${b.icon ? 'inline-flex items-center gap-1' : ''}`}>
              {b.icon && <b.icon className="h-3 w-3" />}
              {b.label}
            </span>
          ))}
        </div>
      )}

      {/* Tags */}
      {tags && tags.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-3">
          {tags.slice(0, 3).map((tag) => (
            <span key={tag} className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary">{tag}</span>
          ))}
          {tags.length > 3 && <span className="text-xs text-content-muted">+{tags.length - 3}</span>}
        </div>
      )}

      {/* Footer */}
      {(footerLeft || footerRight) && (
        <div className="flex items-center justify-between text-xs text-content-muted">
          {footerLeft && <span>{footerLeft}</span>}
          {footerRight && <span>{footerRight}</span>}
        </div>
      )}
    </div>
  );
}
