// SPDX-License-Identifier: AGPL-3.0-or-later
/** T1 — the guided tour's decisions, as pure functions (route + counts + run state → step). */
import { describe, it, expect } from 'vitest';
import { nextStep, normalizePath, shouldOfferTour } from './tourLogic';
import { TOUR_STEPS, type TourFacts, type TourStepId } from './tourSteps';

const facts = (p: Partial<TourFacts> = {}): TourFacts => ({ path: '/', domainCount: 0, serviceCount: 0, done: false, skippedThisSession: false, acknowledged: [], ...p });
const stepId = (f: TourFacts) => { const d = nextStep(f); return d.kind === 'step' ? d.step.id : d.kind; };
const ack = (...ids: TourStepId[]) => ids;

describe('normalizePath', () => {
  it('drops query, hash and trailing slashes; empty → /', () => {
    expect(normalizePath('/domains/new/?x=1#a')).toBe('/domains/new');
    expect(normalizePath('')).toBe('/');
    expect(normalizePath('/')).toBe('/');
  });
});

describe('nextStep — the journey, step by step', () => {
  it('starts on the dashboard, then points at Domains', () => {
    expect(stepId(facts())).toBe('dashboard');
    expect(stepId(facts({ acknowledged: ack('dashboard') }))).toBe('nav-domains');
  });
  it('on /domains → the add button; on /domains/new → name then instance; then idle while the wizard is filled', () => {
    const a = ack('dashboard');
    expect(stepId(facts({ path: '/domains', acknowledged: a }))).toBe('domains-add');
    expect(stepId(facts({ path: '/domains/new', acknowledged: a }))).toBe('domain-name');
    expect(stepId(facts({ path: '/domains/new', acknowledged: [...a, 'domain-name'] }))).toBe('domain-instance');
    expect(stepId(facts({ path: '/domains/new', acknowledged: [...a, 'domain-name', 'domain-instance'] }))).toBe('idle');
  });
  it('the domain exists → Services; /services → add; /services/new → name then backend', () => {
    const a = ack('dashboard', 'domain-name', 'domain-instance');
    expect(stepId(facts({ path: '/domains/abc', domainCount: 1, acknowledged: a }))).toBe('nav-services');
    expect(stepId(facts({ path: '/services', domainCount: 1, acknowledged: a }))).toBe('services-add');
    expect(stepId(facts({ path: '/services/new', domainCount: 1, acknowledged: a }))).toBe('service-name');
    expect(stepId(facts({ path: '/services/new', domainCount: 1, acknowledged: [...a, 'service-name'] }))).toBe('service-backend');
  });
  it('domain and service exist → canvas; acknowledging the canvas step finishes the tour', () => {
    const a = ack('dashboard');
    expect(stepId(facts({ path: '/services/xyz', domainCount: 1, serviceCount: 1, acknowledged: a }))).toBe('nav-canvas');
    expect(stepId(facts({ path: '/canvas', domainCount: 1, serviceCount: 1, acknowledged: a }))).toBe('canvas');
    expect(stepId(facts({ path: '/canvas', domainCount: 1, serviceCount: 1, acknowledged: [...a, 'canvas'] }))).toBe('finished');
  });
});

describe('nextStep — robustness', () => {
  it('done or skipped for this session → off, whatever the route', () => {
    expect(nextStep(facts({ done: true })).kind).toBe('off');
    expect(nextStep(facts({ skippedThisSession: true, path: '/domains' })).kind).toBe('off');
  });
  it('steps already satisfied by the data are skipped (a domain already exists → straight to services)', () => {
    expect(stepId(facts({ path: '/', domainCount: 2, acknowledged: ack('dashboard') }))).toBe('nav-services');
  });
  it('user wanders off-route: the nav step comes back instead of a dead end', () => {
    expect(stepId(facts({ path: '/settings', acknowledged: ack('dashboard') }))).toBe('nav-domains');
    expect(stepId(facts({ path: '/backends', domainCount: 1, acknowledged: ack('dashboard') }))).toBe('nav-services');
  });
  it('trailing slash / query on the route still match', () => {
    expect(stepId(facts({ path: '/domains/?tab=x', acknowledged: ack('dashboard') }))).toBe('domains-add');
  });
  it('the dashboard step only shows on the dashboard (no forced detour back home)', () => {
    expect(stepId(facts({ path: '/domains' }))).toBe('domains-add');
  });
  it('the data order of the steps is the journey order and every step has an anchor and a route', () => {
    expect(TOUR_STEPS.map((s) => s.id)).toEqual(['dashboard', 'nav-domains', 'domains-add', 'domain-name', 'domain-instance', 'nav-services', 'services-add', 'service-name', 'service-backend', 'nav-canvas', 'canvas']);
    for (const s of TOUR_STEPS) { expect(s.anchor).toBeTruthy(); expect(s.route.startsWith('/')).toBe(true); }
    expect(TOUR_STEPS.filter((s) => s.last).map((s) => s.id)).toEqual(['canvas']);
  });
});

describe('shouldOfferTour', () => {
  it('admin, not done, no domain → offered', () => { expect(shouldOfferTour({ role: 'ADMIN', done: false, domainCount: 0 })).toBe(true); });
  it('an existing install (domains present) never sees it', () => { expect(shouldOfferTour({ role: 'ADMIN', done: false, domainCount: 3 })).toBe(false); });
  it('done, or not an admin → not offered', () => {
    expect(shouldOfferTour({ role: 'ADMIN', done: true, domainCount: 0 })).toBe(false);
    expect(shouldOfferTour({ role: 'OPERATOR', done: false, domainCount: 0 })).toBe(false);
    expect(shouldOfferTour({ role: undefined, done: false, domainCount: 0 })).toBe(false);
  });
});
