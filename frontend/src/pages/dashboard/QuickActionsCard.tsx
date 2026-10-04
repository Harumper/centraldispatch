// SPDX-License-Identifier: AGPL-3.0-or-later
/** Quick-actions card of the dashboard (Q3): three static links, no data. */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Squares2X2Icon, ServerStackIcon, GlobeAltIcon } from '@heroicons/react/24/outline';

export default function QuickActionsCard() {
  const { t } = useTranslation(['dashboard']);
  return (
        <div className="bg-surface-secondary rounded-xl p-6 border border-border">
          <h2 className="text-lg font-semibold text-content-primary mb-4">{t('dashboard:quickActions.title')}</h2>
          <div className="space-y-3">
            <Link
              to="/canvas"
              className="flex items-center p-4 bg-surface-tertiary rounded-lg hover:bg-surface-tertiary transition-colors"
            >
              <Squares2X2Icon className="h-8 w-8 text-primary-400 mr-4" />
              <div>
                <p className="text-content-primary font-medium">{t('dashboard:quickActions.openCanvas')}</p>
                <p className="text-content-secondary text-sm">
                  {t('dashboard:quickActions.openCanvasDesc')}
                </p>
              </div>
            </Link>
            <Link
              to="/containers"
              className="flex items-center p-4 bg-surface-tertiary rounded-lg hover:bg-surface-tertiary transition-colors"
            >
              <ServerStackIcon className="h-8 w-8 text-purple-400 mr-4" />
              <div>
                <p className="text-content-primary font-medium">{t('dashboard:quickActions.addInstance')}</p>
                <p className="text-content-secondary text-sm">
                  {t('dashboard:quickActions.addInstanceDesc')}
                </p>
              </div>
            </Link>
            <Link
              to="/domains"
              className="flex items-center p-4 bg-surface-tertiary rounded-lg hover:bg-surface-tertiary transition-colors"
            >
              <GlobeAltIcon className="h-8 w-8 text-green-400 mr-4" />
              <div>
                <p className="text-content-primary font-medium">{t('dashboard:quickActions.addDomain')}</p>
                <p className="text-content-secondary text-sm">
                  {t('dashboard:quickActions.addDomainDesc')}
                </p>
              </div>
            </Link>
          </div>
        </div>
  );
}
