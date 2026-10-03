// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { MapIcon } from '@heroicons/react/24/outline';
import type { AxiosResponse } from 'axios';
import { domainApi, usersApi } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import { useTourStore } from './tourStore';
import { shouldOfferTour } from './tourLogic';
import { TOUR_DOMAIN_COUNT_KEY } from './TourController';

/**
 * Discreet dashboard prompt (never a modal): offered to an admin who has not done the tour, on an
 * instance with NO domain — an existing install never sees it. Hidden while a tour runs, and for
 * the rest of the session once skipped.
 */
export default function TourOffer() {
  const { t } = useTranslation(['tour']);
  const { user, checkAuth } = useAuthStore();
  const { active, skippedThisSession, start } = useTourStore();
  const candidate = user?.role === 'ADMIN' && !user.onboardingDone && !active && !skippedThisSession;
  const domains = useQuery({
    queryKey: TOUR_DOMAIN_COUNT_KEY, enabled: candidate,
    queryFn: () => domainApi.getDomains().then((r: AxiosResponse) => (Array.isArray(r.data) ? r.data.length : 0)),
  });
  if (!candidate || !domains.isSuccess) return null;
  if (!shouldOfferTour({ role: user?.role, done: !!user?.onboardingDone, domainCount: domains.data })) return null;
  const dismiss = () => { void usersApi.markOnboardingDone().then(() => checkAuth()).catch(() => {}); };
  return (
    <div className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-primary-500/30 bg-primary-500/10 px-4 py-3" data-testid="tour-offer">
      <MapIcon className="h-5 w-5 text-primary-300 shrink-0" />
      <div className="flex-1 min-w-[12rem]">
        <p className="text-sm font-medium text-content-primary">{t('tour:offer.title')}</p>
        <p className="text-xs text-content-secondary">{t('tour:offer.body')}</p>
      </div>
      <button type="button" onClick={dismiss} className="px-3 py-1.5 text-sm text-content-muted hover:text-content-primary">{t('tour:dismiss')}</button>
      <button type="button" onClick={start} className="px-4 py-1.5 bg-primary-600 hover:bg-primary-700 rounded-lg text-sm text-white">{t('tour:offer.start')}</button>
    </div>
  );
}
