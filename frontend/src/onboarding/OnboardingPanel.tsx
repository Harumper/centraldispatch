// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CheckCircleIcon, ChevronDownIcon, ChevronUpIcon, MapIcon } from '@heroicons/react/24/outline';
import type { AxiosResponse } from 'axios';
import { domainApi, serviceApi, traefikApi, usersApi } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import { useTourStore } from './tourStore';
import { shouldOfferTour } from './tourLogic';
import { checklistItems, checklistProgress, shouldShowChecklist } from './checklistLogic';
import { TOUR_DOMAIN_COUNT_KEY } from './TourController';
import TourOffer from './TourOffer';

const listCount = (r: AxiosResponse) => (Array.isArray(r.data) ? r.data.length : 0);

/**
 * THE single onboarding block of the dashboard: the first-steps checklist (derived from what
 * exists) with the guided-tour button inside it; when the checklist is hidden or complete, the
 * plain tour offer alone (if it still applies). Never two stacked cards.
 */
export default function OnboardingPanel() {
  const { t } = useTranslation(['tour']);
  const { user, checkAuth } = useAuthStore();
  const { active, skippedThisSession, start } = useTourStore();
  const [open, setOpen] = useState(true);
  const candidate = user?.role === 'ADMIN' && !user.checklistHidden;
  const instances = useQuery({ queryKey: ['onboarding', 'instances'], enabled: candidate, queryFn: () => traefikApi.getInstances().then((r: AxiosResponse) => (Array.isArray(r.data) ? r.data : [])) });
  const domains = useQuery({ queryKey: TOUR_DOMAIN_COUNT_KEY, enabled: candidate, queryFn: () => domainApi.getDomains().then(listCount) });
  const services = useQuery({ queryKey: ['onboarding', 'service-count'], enabled: candidate, queryFn: () => serviceApi.getServices().then(listCount) });

  if (!candidate) return <TourOffer />;
  if (!instances.isSuccess || !domains.isSuccess || !services.isSuccess) return null;
  const items = checklistItems({ instances: instances.data, domainCount: domains.data, serviceCount: services.data });
  if (!shouldShowChecklist({ role: user?.role, hidden: !!user?.checklistHidden, items })) return <TourOffer />;
  const progress = checklistProgress(items);
  const offerTour = !active && !skippedThisSession && shouldOfferTour({ role: user?.role, done: !!user?.onboardingDone, domainCount: domains.data });
  const hide = () => { void usersApi.hideChecklist().then(() => checkAuth()).catch(() => {}); };

  return (
    <section className="mb-6 rounded-lg border border-primary-500/30 bg-primary-500/10" data-testid="onboarding-panel" aria-label={t('tour:checklist.title')}>
      <div className="flex items-center gap-3 px-4 py-3">
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex flex-1 items-center gap-2 text-left" aria-expanded={open}>
          <span className="text-sm font-medium text-content-primary">{t('tour:checklist.title')}</span>
          <span className="text-xs rounded px-2 py-0.5 bg-primary-500/20 text-primary-300" data-testid="checklist-progress">{progress.done}/{progress.total}</span>
          {open ? <ChevronUpIcon className="h-4 w-4 text-content-muted" /> : <ChevronDownIcon className="h-4 w-4 text-content-muted" />}
        </button>
        {offerTour && (
          <button type="button" onClick={start} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary-600 hover:bg-primary-700 rounded-lg text-sm text-white" data-testid="panel-tour">
            <MapIcon className="h-4 w-4" /> {t('tour:offer.start')}
          </button>
        )}
        <button type="button" onClick={hide} className="px-2 py-1.5 text-sm text-content-muted hover:text-content-primary">{t('tour:checklist.hide')}</button>
      </div>
      {open && (
        <ul className="px-4 pb-3 space-y-1.5">
          {items.map((it) => (
            <li key={it.id} className="flex items-center gap-2 text-sm" data-testid={`checklist-${it.id}`} data-done={it.done}>
              {it.done ? <CheckCircleIcon className="h-4 w-4 text-green-400" /> : <span className="h-4 w-4 rounded-full border border-content-muted" aria-hidden="true" />}
              {it.done || !it.to
                ? <span className={it.done ? 'text-content-muted line-through' : 'text-content-primary'}>{t(`tour:checklist.items.${it.id}`)}</span>
                : <Link to={it.to} className="text-primary-300 hover:text-primary-200 underline">{t(`tour:checklist.items.${it.id}`)}</Link>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
