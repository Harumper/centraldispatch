// SPDX-License-Identifier: AGPL-3.0-or-later
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRightIcon } from '@heroicons/react/24/outline';

interface BreadcrumbCrumb {
  label: string;
  to?: string;
}

interface NewPageHeaderProps {
  title: string;
  description?: string;
  icon: React.ComponentType<{ className?: string }>;
  crumbs: BreadcrumbCrumb[];
  returnHint?: { label: string; to: string } | null;
}

/**
 * Consistent header used by every /xxx/new page:
 *   [breadcrumbs]
 *   [icon] title
 *          description
 *   [optional "You came from X" banner when returnTo is set]
 */
export default function NewPageHeader({ title, description, icon: Icon, crumbs, returnHint }: NewPageHeaderProps) {
  const { t } = useTranslation('common');

  return (
    <div className="mb-8">
      {crumbs.length > 0 && (
        <nav aria-label={t('breadcrumb')} className="flex items-center gap-1.5 text-sm text-content-secondary mb-4">
          {crumbs.map((c, i) => (
            <span key={i} className="flex items-center gap-1.5">
              {c.to ? (
                <Link to={c.to} className="hover:text-content-primary transition-colors">{c.label}</Link>
              ) : (
                <span className="text-content-primary">{c.label}</span>
              )}
              {i < crumbs.length - 1 && <ChevronRightIcon className="h-4 w-4 text-content-muted" />}
            </span>
          ))}
        </nav>
      )}

      <div className="flex items-center gap-4">
        <div className="p-4 rounded-xl bg-surface-tertiary border border-border">
          <Icon className="h-8 w-8 text-content-secondary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-content-primary">{title}</h1>
          {description && <p className="text-content-secondary mt-1">{description}</p>}
        </div>
      </div>

      {returnHint && (
        <div className="mt-6 p-4 bg-primary-500/10 border border-primary-500/30 rounded-lg flex items-center justify-between">
          <div className="text-sm text-content-primary">
            {t('newPage.returnBanner', { label: returnHint.label })}
          </div>
          <Link to={returnHint.to} className="text-sm text-primary-400 hover:text-primary-300 font-medium">
            {t('newPage.returnNow')}
          </Link>
        </div>
      )}
    </div>
  );
}
