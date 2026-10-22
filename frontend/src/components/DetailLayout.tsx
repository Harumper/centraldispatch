// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeftIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';

export interface DetailTab {
  key: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
}

/** A related page (« More / Links » zone): where this entity's other facets are managed. */
export interface DetailLink {
  label: string;
  to: string;
  icon?: React.ComponentType<{ className?: string }>;
  testId?: string;
}

export interface DetailLayoutProps {
  back: { label: string; onClick: () => void };
  /** The complete coloured square (each page picks its colour / status tint). */
  icon: ReactNode;
  title: string;
  /** Line under the title (e.g. "Assigned to …"). */
  subtitle?: ReactNode;
  /** Badge row under the title/subtitle. */
  badges?: ReactNode;
  /** Right side of the header. */
  actions?: ReactNode;
  /** Banners, modals — rendered between the header and the tab bar. */
  belowHeader?: ReactNode;
  /** « More / Links » zone under the header — the related pages (distinct from the header's actions). */
  links?: DetailLink[];
  tabs?: { items: DetailTab[]; active: string; onChange: (key: string) => void };
  /** Full height: the content fills the window down to its bottom (viewer panels — logs, previews); forms keep their natural height. */
  fill?: boolean;
  /**
   * The ONE place deletion lives (a <DangerZone>). With tabs: its own LAST tab « Danger zone » (DANGER_TAB), the same on
   * every tabbed detail page — never shown on the other tabs. Without tabs (the user page): at the bottom of its view.
   */
  dangerZone?: ReactNode;
  /** true (default): children inside the content card; false: the page owns its cards. */
  card?: boolean;
  /** Content-aware width (C1): 7xl for detail pages with tables/YAML/logs (default), 5xl for form-centric details, 3xl for narrow forms. */
  maxWidth?: '3xl' | '5xl' | '6xl' | '7xl';
  loading?: boolean;
  notFound?: { label: string };
  children?: ReactNode;
}

/** The key of the dedicated danger-zone tab DetailLayout appends (the page's `tabs.onChange` receives it). */
export const DANGER_TAB = 'danger';

const MAX_WIDTH = { '3xl': 'max-w-3xl', '5xl': 'max-w-5xl', '6xl': 'max-w-6xl', '7xl': 'max-w-7xl' } as const;
/** Responsive page padding shared by every page container (C1). */
export const PAGE_PADDING = 'p-4 sm:p-8';

/**
 * Shared skeleton of every entity detail page — extracted verbatim from
 * DomainDetail (the cleanest instance of the pattern): back link, header
 * (icon square, title, subtitle, badges, actions), tab bar, content card.
 * Tabs carry role=tablist / aria-selected (only WafDetail had them before).
 */
export default function DetailLayout({ back, icon, title, subtitle, badges, actions, belowHeader, links, tabs, fill, dangerZone, card = true, maxWidth = '7xl', loading, notFound, children }: DetailLayoutProps) {
  const { t } = useTranslation('common');
  const onDangerTab = !!dangerZone && !!tabs && tabs.active === DANGER_TAB;
  if (loading) {
    return (
      <div className={`${PAGE_PADDING} flex justify-center py-24`}>
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
      </div>
    );
  }
  if (notFound) {
    return (
      <div className={PAGE_PADDING}>
        <button onClick={back.onClick} className="flex items-center gap-2 text-content-secondary hover:text-content-primary mb-4">
          <ArrowLeftIcon className="h-4 w-4" /> {back.label}
        </button>
        <div className="text-center py-24 text-content-secondary">{notFound.label}</div>
      </div>
    );
  }

  return (
    // fill: the page takes the height the shell gives it (Layout's content box) and hands it down — tabs keep theirs, the card takes the rest
    <div className={`${PAGE_PADDING} ${MAX_WIDTH[maxWidth]} mx-auto${fill ? ' h-full flex flex-col' : ''}`} data-fill={fill || undefined}>
      <button onClick={back.onClick} className="flex items-center gap-2 text-content-secondary hover:text-content-primary mb-6 transition-colors">
        <ArrowLeftIcon className="h-4 w-4" /> {back.label}
      </button>

      {/* Header */}
      {/* Wrap-safe: a long title or many badges wrap inside the window, never push it wider */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div className="flex items-center gap-4 sm:gap-6 min-w-0">
          <div className="shrink-0">{icon}</div>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-content-primary [overflow-wrap:anywhere]">{title}</h1>
            {subtitle && <p className="text-sm text-content-secondary mt-0.5">{subtitle}</p>}
            {badges && <div className="flex flex-wrap items-center gap-2 mt-1.5">{badges}</div>}
          </div>
        </div>
        {actions}
      </div>

      {links && links.length > 0 && (
        <nav aria-label={t('relatedLinks')} className="flex flex-wrap items-center gap-2 -mt-4 mb-6" data-testid="detail-links">
          <span className="text-xs text-content-muted">{t('relatedLinks')}</span>
          {links.map(({ label, to, icon: Icon, testId }) => (
            <Link key={to} to={to} data-testid={testId}
              className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg border border-border bg-surface-secondary text-link hover:text-link-hover hover:border-border-secondary transition-colors">
              {Icon && <Icon className="h-3.5 w-3.5" />}{label}
            </Link>
          ))}
        </nav>
      )}

      {belowHeader}

      {tabs && (
        <div className="flex gap-2 mb-8 pb-4 border-b border-border/50 overflow-x-auto shrink-0" role="tablist">
          {[...tabs.items, ...(dangerZone ? [{ key: DANGER_TAB, label: t('common:dangerZone'), icon: ExclamationTriangleIcon }] : [])].map(({ key, label, icon: Icon }) => (
            <button key={key} role="tab" aria-selected={tabs.active === key} onClick={() => tabs.onChange(key)}
              className={`shrink-0 whitespace-nowrap flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                tabs.active === key ? 'bg-primary-600 text-white' : 'bg-surface-secondary text-content-secondary hover:bg-surface-tertiary hover:text-content-primary'
              }`}>
              {Icon && <Icon className="h-4 w-4" />}
              {label}
            </button>
          ))}
        </div>
      )}

      {/* On the danger tab: the zone alone (the page's own panels all answer to other tabs; its dialogs still mount) */}
      {onDangerTab ? <>{dangerZone}{children}</> : card
        ? <div className={`bg-surface-secondary rounded-xl border border-border p-8${fill ? ' flex-1 min-h-[24rem] flex flex-col' : ''}`}>{children}</div>
        : children}

      {dangerZone && !tabs && <div className="mt-8 shrink-0">{dangerZone}</div>}
    </div>
  );
}
