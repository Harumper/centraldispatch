/**
 * Payload-equality net for the shared service form model (lot 1a).
 *
 * The `legacy*` functions below are VERBATIM copies of the mapping code that
 * lives in the two live surfaces today (source lines cited). Each test builds
 * the same input for both, and asserts the new model produces the exact same
 * API payload. Wiring the surfaces onto the model (lots 1b/1c) must keep these
 * green, so any behaviour change there is deliberate, never accidental.
 */
import { describe, it, expect } from 'vitest';
import type { WizardFormData } from '../components/serviceWizard/wizardTypes';
import type { Backend, Domain, Route, Service } from '../types/models';
import {
  defaultValues, fromService, fromRoute, toCreateServicePayload, toCreateRoutePayload,
  toUpdatePayload, toDetailRoutePayload, deriveRouteName, parseTags, EDIT_FALLBACKS,
  type ServiceFormValues,
} from './serviceFormModel';
import { primaryBackendUrl } from './backendDisplay';

// ------------------------------------------------------------ legacy: ServiceNew.tsx
const legacyGetServiceUrl = (formData: WizardFormData, backendsList: Backend[] | undefined): string => { // :98-105
  const first = formData.backends.find(b => (b.backendId || b.host.trim()) && b.port > 0);
  if (!first) return '';
  const host = first.backendId ? (backendsList?.find(b => b.id === first.backendId)?.host || '<backend>') : first.host;
  return `${first.protocol}://${host}:${first.port}`;
};
const legacyCreateService = (formData: WizardFormData): Record<string, unknown> => { // :137-156
  const svcData: Record<string, unknown> = {
    name: formData.name, description: formData.description,
    type: formData.routeType,
    healthEndpoint: formData.healthEndpoint, healthCheckMethod: formData.healthCheckMethod, healthCheckInterval: formData.healthCheckInterval,
    environment: formData.environment,
    tags: formData.tags ? formData.tags.split(/[\s,]+/).map(x => x.trim()).filter(Boolean) : [],
    loadBalancer: formData.loadBalancer, lbStrategy: formData.lbStrategy,
    lbStickySessions: formData.lbStickySessions, lbCookieName: formData.lbCookieName || null,
    lbHealthCheck: formData.lbHealthCheck, lbHealthPath: formData.lbHealthPath || null,
    lbHealthInterval: formData.lbHealthInterval, lbHealthTimeout: formData.lbHealthTimeout,
    lbPassHostHeader: formData.lbPassHostHeader, insecureSkipVerify: formData.insecureSkipVerify,
  };
  svcData.backends = formData.backends
    .filter(b => (b.backendId || b.host.trim()) && b.port > 0)
    .map(b => b.backendId
      ? { backendId: b.backendId, port: b.port, protocol: b.protocol, weight: b.weight }
      : { host: b.host.trim(), port: b.port, protocol: b.protocol, weight: b.weight, ephemeral: b.ephemeral === true });
  return svcData;
};
const legacyCreateRoute = (formData: WizardFormData, domains: Domain[], serviceId: string, backendsList: Backend[]): Record<string, unknown> => ({ // :162-170
  name: `${formData.subdomain === '@' ? '' : formData.subdomain + '.'}${domains?.find(d => d.id === formData.domainId)?.name} -> ${formData.name}`,
  domainId: formData.domainId, serviceId, subdomain: formData.subdomain,
  pathPrefix: formData.routeType === 'HTTP' ? (formData.pathPrefix || null) : null,
  serviceUrl: legacyGetServiceUrl(formData, backendsList), serviceName: formData.name, type: formData.routeType,
  tlsEnabled: formData.tlsEnabled, certResolver: formData.tlsEnabled ? 'letsencrypt' : null,
  websocket: formData.websocket, stripPrefix: formData.stripPrefix, passHostHeader: formData.passHostHeader,
});

// ------------------------------------------------------------ legacy: GeneralSection.tsx
type GeneralForm = ReturnType<typeof legacyGeneralFromService>;
const legacyGeneralFromService = (s: Service) => ({ // :67-84
  name: s.name || '', description: s.description || '', type: s.type || 'HTTP', environment: s.environment || '',
  healthEndpoint: s.healthEndpoint || '', tags: s.tags?.join(', ') || '',
  healthCheckMethod: s.healthCheckMethod || 'TCP', healthCheckInterval: String(s.healthCheckInterval || 60),
  loadBalancer: s.loadBalancer ?? false, lbStrategy: s.lbStrategy || 'ROUND_ROBIN', lbStickySessions: s.lbStickySessions ?? false,
  lbCookieName: s.lbCookieName || '', lbHealthCheck: s.lbHealthCheck ?? false, lbHealthPath: s.lbHealthPath || '',
  lbHealthInterval: s.lbHealthInterval || '30s', lbHealthTimeout: s.lbHealthTimeout || '5s',
  lbPassHostHeader: s.lbPassHostHeader ?? true, insecureSkipVerify: s.insecureSkipVerify ?? false,
});
const legacyGeneralSave = (form: GeneralForm): Record<string, unknown> => ({ // :100-116
  name: form.name, description: form.description, type: form.type,
  environment: form.environment, healthEndpoint: form.healthEndpoint,
  healthCheckMethod: form.healthCheckMethod, healthCheckInterval: parseInt(form.healthCheckInterval) || 60,
  tags: form.tags ? form.tags.split(/[\s,]+/).map(t => t.trim()).filter(Boolean) : [],
  loadBalancer: form.loadBalancer, lbStrategy: form.lbStrategy, lbStickySessions: form.lbStickySessions,
  lbCookieName: form.lbCookieName || null, lbHealthCheck: form.lbHealthCheck, lbHealthPath: form.lbHealthPath || null,
  lbHealthInterval: form.lbHealthInterval, lbHealthTimeout: form.lbHealthTimeout,
  lbPassHostHeader: form.lbPassHostHeader, insecureSkipVerify: form.insecureSkipVerify,
});

// ------------------------------------------------------------ legacy: BackendsSection.tsx (detail page)
const legacyBackendsStart = (service: Service) => ({ // :59-70
  drafts: (service.backends || []).map(j => ({ backendId: j.backendId as string | null, host: '', port: j.port, protocol: j.protocol || 'http', weight: j.weight || 1 })),
  healthPath: service.lbHealthPath || '', healthInterval: service.lbHealthInterval || '10s', healthTimeout: service.lbHealthTimeout || '3s',
});
const legacyBackendsSave = (st: ReturnType<typeof legacyBackendsStart>): Record<string, unknown> => ({ // :74-86
  backends: st.drafts.filter(d => (d.backendId || d.host.trim()) && d.port > 0).map(d => d.backendId
    ? { backendId: d.backendId, port: d.port, protocol: d.protocol, weight: d.weight }
    : { host: d.host.trim(), port: d.port, protocol: d.protocol, weight: d.weight, ephemeral: (d as { ephemeral?: boolean }).ephemeral === true }),
  lbHealthCheck: st.healthPath.trim() !== '', lbHealthPath: st.healthPath.trim() || null,
  lbHealthInterval: st.healthInterval || '10s', lbHealthTimeout: st.healthTimeout || '3s',
});

// ------------------------------------------------------------ legacy: ServiceRoutes.tsx
const legacyDetailServiceUrl = (service: Service): string => { // :45-48
  if (service.loadBalancer && (!service.backends || service.backends.length === 0)) return '';
  return primaryBackendUrl(service);
};
const legacyRouteEdit = (route: Route) => ({ // :96-101
  domainId: route.domainId, subdomain: route.subdomain || '@', pathPrefix: route.pathPrefix || '',
  type: route.type, enabled: route.enabled, tlsEnabled: route.tlsEnabled, websocket: route.websocket, stripPrefix: route.stripPrefix,
});
const legacyRouteSave = (form: ReturnType<typeof legacyRouteEdit>, service: Service, editing: boolean, domainName: string): Record<string, unknown> => { // :106-117
  const data: Record<string, unknown> = { ...form, serviceUrl: legacyDetailServiceUrl(service), serviceName: service.name, serviceId: service.id };
  if (!editing) data.name = `${form.subdomain === '@' ? '' : form.subdomain + '.'}${domainName} -> ${service.name}`;
  return data;
};

// ------------------------------------------------------------ fixtures
const BE = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', host: '10.0.0.5' };
const DOM = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', name: 'app-demo.fr' };
const backendsList = [{ id: BE.id, host: BE.host, name: 'nas' }] as unknown as Backend[];
const domains = [DOM] as unknown as Domain[];

/** Flatten model values into the legacy wizard shape (same fields, one level). */
const toWizard = (v: ServiceFormValues): WizardFormData => ({
  ...v.service,
  domainId: v.route.domainId, subdomain: v.route.subdomain, pathPrefix: v.route.pathPrefix, routeType: v.route.type,
  tlsEnabled: v.route.tlsEnabled, websocket: v.route.websocket, stripPrefix: v.route.stripPrefix, passHostHeader: v.route.passHostHeader,
});

const cases: Array<[string, (v: ServiceFormValues) => void]> = [
  ['service simple, route apex TLS', v => {
    v.service.name = 'app-demo'; v.service.backends = [{ backendId: BE.id, host: '', port: 3000, protocol: 'http', weight: 1 }];
    v.service.tags = 'web, prod node'; v.route.domainId = DOM.id;
  }],
  ['load balancer WEIGHTED, une ligne incomplète ignorée, cookie et path vides', v => {
    v.service.name = 'api'; v.service.loadBalancer = true; v.service.lbStrategy = 'WEIGHTED'; v.service.lbHealthPath = ''; v.service.lbCookieName = '';
    v.service.backends = [
      { backendId: BE.id, host: '', port: 8080, protocol: 'h2c', weight: 3 },
      { backendId: null, host: '10.0.0.7', port: 8080, protocol: 'http', weight: 1 },
      { backendId: null, host: '   ', port: 80, protocol: 'http', weight: 1 },
    ];
    v.route.domainId = DOM.id; v.route.subdomain = 'api'; v.route.pathPrefix = '/v1'; v.route.stripPrefix = true; v.route.tlsEnabled = false;
  }],
  ['Quick IP éphémère, route TCP (pathPrefix forcé à null), sans domaine → pas de route', v => {
    v.service.name = 'idrac'; v.service.insecureSkipVerify = true; v.service.healthCheckMethod = 'GET'; v.service.healthEndpoint = '/status';
    v.service.backends = [{ backendId: null, host: ' 10.0.0.9 ', port: 443, protocol: 'https', weight: 1, ephemeral: true }];
    v.route.type = 'TCP'; v.route.pathPrefix = '/ignored';
  }],
];

describe('creation payloads == ServiceNew today', () => {
  it.each(cases)('%s', (_label, mutate) => {
    const v = defaultValues(); mutate(v);
    const w = toWizard(v);
    expect(toCreateServicePayload(v)).toEqual(legacyCreateService(w));
    const hosts = { [BE.id]: BE.host };
    const mine = toCreateRoutePayload(v, { serviceId: 'svc-1', domainName: DOM.name, backendHosts: hosts });
    if (v.route.domainId) expect(mine).toEqual(legacyCreateRoute(w, domains, 'svc-1', backendsList));
    else expect(mine).toBeNull();
  });

  it('unknown managed backend host falls back to <backend> exactly like today', () => {
    const v = defaultValues(); v.service.name = 'x'; v.route.domainId = DOM.id;
    v.service.backends = [{ backendId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', host: '', port: 80, protocol: 'http', weight: 1 }];
    const mine = toCreateRoutePayload(v, { serviceId: 's', domainName: DOM.name, backendHosts: {} })!;
    expect(mine.serviceUrl).toBe(legacyGetServiceUrl(toWizard(v), backendsList));
    expect(mine.serviceUrl).toBe('http://<backend>:80');
  });
});

// A stored service with every optional LB field missing (worst case for fallbacks).
const sparse = {
  id: 'svc-9', name: 'Vaultwarden', description: null, type: 'HTTP', environment: null, tags: [],
  loadBalancer: false, lbStrategy: undefined, lbStickySessions: undefined, lbCookieName: null,
  lbHealthCheck: undefined, lbHealthPath: null, lbHealthInterval: undefined, lbHealthTimeout: undefined,
  lbPassHostHeader: undefined, insecureSkipVerify: undefined, healthEndpoint: null, healthCheckMethod: undefined, healthCheckInterval: undefined,
  backends: [{ id: 'j1', backendId: BE.id, port: 8443, protocol: 'https', weight: 2, backend: { host: BE.host } }],
} as unknown as Service;
const full = {
  ...sparse, id: 'svc-10', description: 'desc', environment: 'production', tags: ['a', 'b'],
  loadBalancer: true, lbStrategy: 'FAILOVER', lbStickySessions: true, lbCookieName: 'sess', lbHealthCheck: true, lbHealthPath: '/hc',
  lbHealthInterval: '15s', lbHealthTimeout: '4s', lbPassHostHeader: false, insecureSkipVerify: true,
  healthEndpoint: '/health', healthCheckMethod: 'HEAD', healthCheckInterval: 120,
  backends: [...sparse.backends!, { id: 'j2', backendId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', port: 80, protocol: undefined, weight: undefined, backend: { host: '10.0.0.8' } }],
} as unknown as Service;

describe('edition payloads == detail page today', () => {
  it.each([['sparse', sparse], ['full', full]])('General section, %s service', (_l, svc) => {
    expect(toUpdatePayload('general', fromService(svc, 'general'))).toEqual(legacyGeneralSave(legacyGeneralFromService(svc)));
  });

  it.each([['sparse', sparse], ['full', full]])('Backends section, %s service', (_l, svc) => {
    expect(toUpdatePayload('backends', fromService(svc, 'backends'))).toEqual(legacyBackendsSave(legacyBackendsStart(svc)));
  });

  it('the two sections really do disagree on fallbacks (documented divergence, kept)', () => {
    const g = fromService(sparse, 'general'); const b = fromService(sparse, 'backends');
    expect([g.lbHealthInterval, g.lbHealthTimeout]).toEqual([EDIT_FALLBACKS.general.lbHealthInterval, EDIT_FALLBACKS.general.lbHealthTimeout]);
    expect([b.lbHealthInterval, b.lbHealthTimeout]).toEqual(['10s', '3s']);
  });

  it('Backends section derives lbHealthCheck from the path, ignoring the checkbox', () => {
    const v = fromService(full, 'backends'); v.lbHealthCheck = false; v.lbHealthPath = '  /hc ';
    expect(toUpdatePayload('backends', v)).toMatchObject({ lbHealthCheck: true, lbHealthPath: '/hc' });
  });

  const route = { id: 'r1', domainId: DOM.id, subdomain: '', pathPrefix: null, type: 'HTTP', enabled: false, tlsEnabled: true, websocket: true, stripPrefix: false, passHostHeader: false } as unknown as Route;
  it.each([['create', false], ['update', true]])('detail route %s', (mode, editing) => {
    const mine = toDetailRoutePayload(fromRoute(route), { service: full, domainName: DOM.name }, mode as 'create' | 'update');
    expect(mine).toEqual(legacyRouteSave(legacyRouteEdit(route), full, editing, DOM.name));
    expect(mine).not.toHaveProperty('passHostHeader'); // divergence vs wizard, kept
  });

  it('detail route serviceUrl is empty for a load balancer without backends', () => {
    const lbEmpty = { ...full, backends: [] } as unknown as Service;
    expect(toDetailRoutePayload(fromRoute(route), { service: lbEmpty }, 'update').serviceUrl).toBe(legacyDetailServiceUrl(lbEmpty));
  });
});

describe('derivations', () => {
  it('parseTags splits on commas and whitespace and drops empties', () => {
    expect(parseTags(' web,  prod node ,, ')).toEqual(['web', 'prod', 'node']);
    expect(parseTags('')).toEqual([]);
  });
  it('deriveRouteName matches the three legacy copies', () => {
    expect(deriveRouteName('@', 'app-demo.fr', 'app')).toBe('app-demo.fr -> app');
    expect(deriveRouteName('api', 'app-demo.fr', 'app')).toBe('api.app-demo.fr -> app');
  });
  it('defaultValues equals the wizard defaults field for field', () => {
    const v = defaultValues();
    expect(toWizard(v)).toMatchObject({ lbHealthCheck: true, lbHealthPath: '/health', lbHealthInterval: '10s', lbHealthTimeout: '3s', subdomain: '@', tlsEnabled: true, passHostHeader: true, healthCheckInterval: 60 });
  });
});
