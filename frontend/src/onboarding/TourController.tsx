// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import type { AxiosResponse } from 'axios';
import { domainApi, serviceApi } from '../services/api';
import { useTourStore } from './tourStore';
import { nextStep } from './tourLogic';
import { decoratePopover, tourDriverConfig } from './tourShell';
import { loadDriver } from './loadDriver';
import { waitForAnchor } from './waitForAnchor';

/** `done`: the tour is finished for this user (persisted in T3). */
interface Props { done: boolean }

const count = (r: AxiosResponse) => (Array.isArray(r.data) ? r.data.length : 0);

/**
 * Mounted once in the layout. While the tour is active it follows the route, waits for the
 * step's anchor (with a timeout), and shows it through Driver.js; a missing anchor gets a
 * centred popover with "Go there" — never a dead end. Inactive (the default) it renders
 * nothing and never loads Driver.js. The wizard's final step starts it (T2).
 */
export default function TourController({ done }: Props) {
  const { t } = useTranslation(['tour']);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { active, acknowledged, skippedThisSession, acknowledge, skip, stop } = useTourStore();
  // Facts, fetched only while a tour runs (polled: the user creates the domain/service meanwhile).
  const domains = useQuery({ queryKey: ['tour', 'domain-count'], enabled: active, refetchInterval: active ? 3000 : false, queryFn: () => domainApi.getDomains().then(count) });
  const services = useQuery({ queryKey: ['tour', 'service-count'], enabled: active, refetchInterval: active ? 3000 : false, queryFn: () => serviceApi.getServices().then(count) });
  const domainCount = domains.data ?? 0;
  const serviceCount = services.data ?? 0;
  const factsReady = domains.isSuccess && services.isSuccess;

  useEffect(() => {
    if (!active || !factsReady) return;
    const decision = nextStep({ path: pathname, domainCount, serviceCount, done, skippedThisSession, acknowledged });
    if (decision.kind === 'finished' || decision.kind === 'off') { stop(); return; }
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
  }, [active, factsReady, pathname, domainCount, serviceCount, done, skippedThisSession, acknowledged, t, navigate, acknowledge, skip, stop]);

  return null;
}
