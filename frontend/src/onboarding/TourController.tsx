// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import type { AxiosResponse } from 'axios';
import { domainApi, serviceApi, usersApi } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import { useTourStore } from './tourStore';
import { nextStep } from './tourLogic';
import { decoratePopover, tourDriverConfig } from './tourShell';
import { loadDriver } from './loadDriver';
import { waitForAnchor } from './waitForAnchor';

export const TOUR_DOMAIN_COUNT_KEY = ['tour', 'domain-count'] as const;
const count = (r: AxiosResponse) => (Array.isArray(r.data) ? r.data.length : 0);

/**
 * Mounted once in the layout. While the tour is active it follows the route, waits for the
 * step's anchor (with a timeout), and shows it through Driver.js; a missing anchor gets a
 * centred popover with "Go there" — never a dead end. Inactive (the default) it renders
 * nothing and never loads Driver.js. The wizard's final step starts it (T2).
 */
export default function TourController() {
  const { t } = useTranslation(['tour']);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { active, acknowledged, skippedThisSession, acknowledge, skip, stop } = useTourStore();
  // Facts, fetched only while a tour runs (polled: the user creates the domain/service meanwhile).
  const domains = useQuery({ queryKey: TOUR_DOMAIN_COUNT_KEY, enabled: active, refetchInterval: active ? 3000 : false, queryFn: () => domainApi.getDomains().then(count) });
  const services = useQuery({ queryKey: ['tour', 'service-count'], enabled: active, refetchInterval: active ? 3000 : false, queryFn: () => serviceApi.getServices().then(count) });
  const domainCount = domains.data ?? 0;
  const serviceCount = services.data ?? 0;
  const factsReady = domains.isSuccess && services.isSuccess;
  const checkAuth = useAuthStore((st) => st.checkAuth);
  /** Only "Finish" and "Don't show again" persist the tour as done (Skip / Esc / reload do not). */
  const recordDone = () => { void usersApi.markOnboardingDone().then(() => checkAuth()).catch(() => {}); };

  useEffect(() => {
    if (!active || !factsReady) return;
    // A run was explicitly started (wizard, offer, replay): the persisted "done" flag only governs the OFFER.
    const decision = nextStep({ path: pathname, domainCount, serviceCount, done: false, skippedThisSession, acknowledged });
    if (decision.kind === 'finished') { stop(); recordDone(); return; }
    if (decision.kind === 'off') { stop(); return; }
    if (decision.kind === 'idle') return;
    const { step } = decision;
    let cancelled = false;
    let instance: { destroy: () => void } | null = null;
    void (async () => {
      const [driver, el] = await Promise.all([loadDriver(), waitForAnchor(step.anchor)]);
      if (cancelled) return;
      const d = driver({
        ...tourDriverConfig(t),
        onPopoverRender: (popover) => decoratePopover(popover, {
          skipLabel: t('tour:skip'), onSkip: () => { d.destroy(); skip(); },
          dismiss: { label: t('tour:dismiss'), onDismiss: () => { d.destroy(); stop(); recordDone(); } },
          go: el ? undefined : { label: t('tour:goThere'), onGo: () => { d.destroy(); navigate(step.route); } },
        }),
        onNextClick: () => { d.destroy(); acknowledge(step.id); },
        // Esc or × (user-initiated only: our own destroy() calls never reach this hook).
        onDestroyStarted: () => { d.destroy(); skip(); },
      });
      instance = d;
      d.highlight({
        ...(el ? { element: el } : {}),
        popover: {
          title: t(`tour:steps.${step.id}.title`), description: t(`tour:steps.${step.id}.body`),
          // A 'click' step waits for the real click (the route change moves on); 'next' steps explain.
          showButtons: step.action === 'click' ? ['close'] : ['next', 'close'],
          doneBtnText: t(step.last ? 'tour:finish' : 'tour:next'), nextBtnText: t(step.last ? 'tour:finish' : 'tour:next'),
        },
      });
    })();
    return () => { cancelled = true; instance?.destroy(); };
  }, [active, factsReady, pathname, domainCount, serviceCount, skippedThisSession, acknowledged, t, navigate, acknowledge, skip, stop]); // eslint-disable-line react-hooks/exhaustive-deps -- recordDone is stable in effect

  return null;
}
