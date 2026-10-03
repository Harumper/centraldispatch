// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The guided tour, as data: ordered steps on the REAL interface (first domain → first
 * service → see it on the canvas). Each step points at a stable `data-tour` anchor and says
 * when it is relevant; `route` is where "Go there" leads when the anchor is not on screen.
 */
export type TourStepId =
  | 'dashboard' | 'nav-domains' | 'domains-add' | 'domain-name' | 'domain-instance'
  | 'nav-services' | 'services-add' | 'service-name' | 'service-backend' | 'nav-canvas' | 'canvas';

export interface TourFacts {
  /** Current pathname (query and trailing slash ignored). */
  path: string;
  domainCount: number;
  serviceCount: number;
  /** Finished or "don't show again" (persisted per user, T3). */
  done: boolean;
  /** Skipped/Esc in this browser session: the tour comes back next session, not now. */
  skippedThisSession: boolean;
  /** Steps whose popover was acknowledged ("Next") during the current run. */
  acknowledged: readonly TourStepId[];
}

export interface TourStep {
  id: TourStepId;
  /** Value of the data-tour attribute to highlight. */
  anchor: string;
  /** Route where the anchor lives ("Go there" when it is missing). */
  route: string;
  /** Pure relevance predicate on the facts (path already normalized). */
  when: (f: TourFacts & { path: string }) => boolean;
  /**
   * 'click': the user clicks the highlighted element (no Next button; the route change moves
   * the tour on). 'next': an explanation acknowledged with Next.
   */
  action: 'click' | 'next';
  /** The canvas step ends the tour. */
  last?: boolean;
}

const at = (p: string, route: string) => p === route;
const under = (p: string, prefix: string) => p === prefix || p.startsWith(`${prefix}/`);
const noDomain = (f: TourFacts) => f.domainCount === 0;
const domainNoService = (f: TourFacts) => f.domainCount > 0 && f.serviceCount === 0;
const both = (f: TourFacts) => f.domainCount > 0 && f.serviceCount > 0;

export const TOUR_STEPS: readonly TourStep[] = [
  // `route` of a nav step is the page it opens: "Go there" (anchor hidden, e.g. collapsed sidebar) does the click.
  { id: 'dashboard', anchor: 'dashboard', route: '/', action: 'next', when: (f) => at(f.path, '/') },
  { id: 'nav-domains', anchor: 'nav-domains', route: '/domains', action: 'click', when: (f) => noDomain(f) && !under(f.path, '/domains') },
  { id: 'domains-add', anchor: 'domains-add', route: '/domains/new', action: 'click', when: (f) => noDomain(f) && at(f.path, '/domains') },
  { id: 'domain-name', anchor: 'domain-name', route: '/domains/new', action: 'next', when: (f) => noDomain(f) && at(f.path, '/domains/new') },
  { id: 'domain-instance', anchor: 'domain-instance', route: '/domains/new', action: 'next', when: (f) => noDomain(f) && at(f.path, '/domains/new') },
  { id: 'nav-services', anchor: 'nav-services', route: '/services', action: 'click', when: (f) => domainNoService(f) && !under(f.path, '/services') },
  { id: 'services-add', anchor: 'services-add', route: '/services/new', action: 'click', when: (f) => domainNoService(f) && at(f.path, '/services') },
  { id: 'service-name', anchor: 'service-name', route: '/services/new', action: 'next', when: (f) => f.serviceCount === 0 && at(f.path, '/services/new') },
  { id: 'service-backend', anchor: 'service-backend', route: '/services/new', action: 'next', when: (f) => f.serviceCount === 0 && at(f.path, '/services/new') },
  { id: 'nav-canvas', anchor: 'nav-canvas', route: '/canvas', action: 'click', when: (f) => both(f) && !at(f.path, '/canvas') },
  { id: 'canvas', anchor: 'canvas', route: '/canvas', action: 'next', when: (f) => both(f) && at(f.path, '/canvas'), last: true },
];
