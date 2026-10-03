// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Pure decisions of the guided tour (no DOM, no Driver.js): fully unit-tested.
 * Driver.js only RENDERS what these functions decide.
 */
import { TOUR_STEPS, type TourFacts, type TourStep } from './tourSteps';

export type TourDecision =
  | { kind: 'off' }                  // done, or skipped for this session
  | { kind: 'finished' }             // the last step was acknowledged: mark done (T3)
  | { kind: 'idle' }                 // tour running, nothing to point at right now (e.g. filling a wizard)
  | { kind: 'step'; step: TourStep };

/** "/domains/new/?x=1" → "/domains/new"; "" → "/". */
export function normalizePath(path: string): string {
  const p = path.split(/[?#]/)[0].replace(/\/+$/, '');
  return p === '' ? '/' : p;
}

/** The step to show now: the first relevant, not yet acknowledged step, in tour order. */
export function nextStep(facts: TourFacts, steps: readonly TourStep[] = TOUR_STEPS): TourDecision {
  if (facts.done || facts.skippedThisSession) return { kind: 'off' };
  const last = steps.find((s) => s.last);
  if (last && facts.acknowledged.includes(last.id)) return { kind: 'finished' };
  const f = { ...facts, path: normalizePath(facts.path) };
  const step = steps.find((s) => !facts.acknowledged.includes(s.id) && s.when(f));
  return step ? { kind: 'step', step } : { kind: 'idle' };
}

export interface OfferFacts { role: string | undefined; done: boolean; domainCount: number }

/**
 * Offer the tour only to an admin who has not done it, on an instance with NO domain yet:
 * an existing install (domains already there) never sees it — replay stays in Settings.
 */
export function shouldOfferTour(f: OfferFacts): boolean {
  return f.role === 'ADMIN' && !f.done && f.domainCount === 0;
}
