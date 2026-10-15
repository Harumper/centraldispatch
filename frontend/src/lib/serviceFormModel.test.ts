// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Shared service form model.
 *
 * Creation: payload-equality net against the VERBATIM legacy wizard code in
 * src/test/legacyServicePayloads.ts — still byte-identical, with one decided
 * exception (lot 1c): `lbHealthCheck` is derived from a non-empty health path,
 * so the legacy "checkbox off + path set" combination no longer exists.
 *
 * Edition: the reconciled behaviour of lot 1c (no legacy reference on purpose —
 * the old per-section payloads were the divergence being removed).
 */
import { describe, it, expect } from 'vitest';
import type { Backend, Domain, Route, Service } from '../types/models';
import {
  defaultValues, fromService, fromRoute, deriveServiceType, toCreateServicePayload, toCreateRoutePayload,
  toUpdatePayload, toDetailRoutePayload, deriveRouteName, parseTags, isHealthCheckEnabled, HEALTH_CHECK_FALLBACKS,
  type ServiceFormValues,
} from './serviceFormModel';
import {
  LEGACY_DEFAULT_FORM_DATA, legacyGetServiceUrl, legacyCreateService, legacyCreateRoute, type LegacyWizardFormData,
} from '../test/legacyServicePayloads';

// ------------------------------------------------------------ fixtures
const BE = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', host: '10.0.0.5' };
const DOM = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', name: 'alpha.example.test' };
const backendsList = [{ id: BE.id, host: BE.host, name: 'nas' }] as unknown as Backend[];
const domains = [DOM] as unknown as Domain[];

/** Flatten model values into the legacy wizard shape. `lbHealthCheck` follows the path (lot 1c decision 5). */
const toWizard = (v: ServiceFormValues): LegacyWizardFormData => {
  const flat: Record<string, unknown> = {
    ...v.service, lbHealthCheck: isHealthCheckEnabled(v.service.lbHealthPath),
    domainId: v.route.domainId, subdomain: v.route.subdomain, pathPrefix: v.route.pathPrefix, routeType: v.route.type,
    tlsEnabled: v.route.tlsEnabled, websocket: v.route.websocket, stripPrefix: v.route.stripPrefix, passHostHeader: v.route.passHostHeader,
  };
  delete flat.type; // the legacy wizard had no service-level type: it was derived from routeType at submit
  return flat as unknown as LegacyWizardFormData;
};

const cases: Array<[string, (v: ServiceFormValues) => void]> = [
  ['service simple, route apex TLS', v => {
    v.service.name = 'alpha'; v.service.backends = [{ backendId: BE.id, host: '', port: 3000, protocol: 'http', weight: 1 }];
    v.service.tags = 'web, prod node'; v.route.domainId = DOM.id;
  }],
  ['load balancer WEIGHTED, ligne incomplète ignorée, health path vide → lbHealthCheck false', v => {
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

describe('creation payloads == legacy ServiceNew (lbHealthCheck derived from the path)', () => {
  it.each(cases)('%s', (_label, mutate) => {
    const v = defaultValues(); mutate(v);
    const w = toWizard(v);
    expect(toCreateServicePayload(v)).toEqual(legacyCreateService(w));
    const mine = toCreateRoutePayload(v, { serviceId: 'svc-1', domainName: DOM.name, backendHosts: { [BE.id]: BE.host } });
    if (v.route.domainId) expect(mine).toEqual(legacyCreateRoute(w, domains, 'svc-1', backendsList));
    else expect(mine).toBeNull();
  });

  it('lbHealthCheck is true iff the health path is non-empty (decision 5)', () => {
    const v = defaultValues(); v.service.name = 'x';
    expect(toCreateServicePayload(v)).toMatchObject({ lbHealthCheck: true, lbHealthPath: '/health' });
    v.service.lbHealthPath = '   ';
    expect(toCreateServicePayload(v)).toMatchObject({ lbHealthCheck: false, lbHealthPath: '   ' });
  });

  it('unknown managed backend host falls back to <backend> exactly like the legacy page', () => {
    const v = defaultValues(); v.service.name = 'x'; v.route.domainId = DOM.id;
    v.service.backends = [{ backendId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', host: '', port: 80, protocol: 'http', weight: 1 }];
    const mine = toCreateRoutePayload(v, { serviceId: 's', domainName: DOM.name, backendHosts: {} })!;
    expect(mine.serviceUrl).toBe(legacyGetServiceUrl(toWizard(v), backendsList));
    expect(mine.serviceUrl).toBe('http://<backend>:80');
  });

  it('defaultValues equals the legacy wizard DEFAULT_FORM_DATA field for field', () => {
    expect(toWizard(defaultValues())).toEqual(LEGACY_DEFAULT_FORM_DATA);
  });
});

// A stored service with every optional LB field missing (worst case for fallbacks).
const sparse = {
  id: 'svc-9', name: 'Vaultwarden', description: null, type: 'TCP', environment: null, tags: [],
  loadBalancer: false, lbStrategy: undefined, lbStickySessions: undefined, lbCookieName: null,
  lbHealthCheck: undefined, lbHealthPath: null, lbHealthInterval: undefined, lbHealthTimeout: undefined,
  lbPassHostHeader: undefined, insecureSkipVerify: undefined, healthEndpoint: null, healthCheckMethod: undefined, healthCheckInterval: undefined,
  backends: [{ id: 'j1', backendId: BE.id, port: 8443, protocol: 'https', weight: 2, backend: { host: BE.host } }],
  routes: [],
} as unknown as Service;
const full = {
  ...sparse, id: 'svc-10', type: 'UDP', description: 'desc', environment: 'production', tags: ['a', 'b'],
  loadBalancer: true, lbStrategy: 'FAILOVER', lbStickySessions: true, lbCookieName: 'sess', lbHealthCheck: false, lbHealthPath: '/hc',
  lbHealthInterval: '15s', lbHealthTimeout: '4s', lbPassHostHeader: false, insecureSkipVerify: true,
  healthEndpoint: '/health', healthCheckMethod: 'HEAD', healthCheckInterval: 120,
  backends: [...sparse.backends!, { id: 'j2', backendId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', port: 80, protocol: undefined, weight: undefined, backend: { host: '10.0.0.8' } }],
  routes: [{ id: 'r1', type: 'HTTP', domainId: DOM.id, subdomain: '@', enabled: true, tlsEnabled: true, websocket: false, stripPrefix: false, passHostHeader: true }],
} as unknown as Service;

describe('edition — reconciled behaviour (lot 1c)', () => {
  it('one fallback set for the Traefik health check: empty path, 10s, 3s (decision 2)', () => {
    const v = fromService(sparse);
    expect([v.lbHealthPath, v.lbHealthInterval, v.lbHealthTimeout]).toEqual(['', '10s', '3s']);
    expect(HEALTH_CHECK_FALLBACKS).toEqual({ lbHealthPath: '', lbHealthInterval: '10s', lbHealthTimeout: '3s' });
  });

  it('type is derived from the first route, else the stored value (decision 3)', () => {
    expect(deriveServiceType(full)).toBe('HTTP');   // stored UDP, first route HTTP → HTTP
    expect(deriveServiceType(sparse)).toBe('TCP');  // no route → stored value
    expect(fromService(full).type).toBe('HTTP');
    expect(toUpdatePayload('general', fromService(full))).toMatchObject({ type: 'HTTP' });
  });

  it('Track 1 lot 2-bis: a skip-verify is only sent with an https backend (the server refuses a dead one)', () => {
    const base = fromService(full);
    const http = { ...base, insecureSkipVerify: true, backends: base.backends.map((b) => ({ ...b, protocol: 'http' })) };
    const https = { ...http, backends: [...http.backends, { ...http.backends[0], protocol: 'https' }] };
    expect(toUpdatePayload('general', http)).toMatchObject({ insecureSkipVerify: false });
    expect(toUpdatePayload('general', https)).toMatchObject({ insecureSkipVerify: true });
    expect(toCreateServicePayload({ ...defaultValues(), service: { ...defaultValues().service, insecureSkipVerify: true } })).toMatchObject({ insecureSkipVerify: false });
  });

  it('General PUT carries identity, monitoring and LB settings — never the health check (decision 1)', () => {
    const payload = toUpdatePayload('general', fromService(full));
    expect(payload).toEqual({
      name: 'Vaultwarden', description: 'desc', type: 'HTTP', environment: 'production',
      healthEndpoint: '/health', healthCheckMethod: 'HEAD', healthCheckInterval: 120, tags: ['a', 'b'],
      loadBalancer: true, lbStrategy: 'FAILOVER', lbStickySessions: true, lbCookieName: 'sess',
      lbPassHostHeader: false, insecureSkipVerify: true,
    });
    for (const k of ['lbHealthCheck', 'lbHealthPath', 'lbHealthInterval', 'lbHealthTimeout']) expect(payload).not.toHaveProperty(k);
  });

  it('Backends PUT carries rows + health check, flag derived from the path even if the stored flag was false (decisions 1, 5)', () => {
    const payload = toUpdatePayload('backends', fromService(full));
    expect(payload).toEqual({
      backends: [
        { backendId: BE.id, port: 8443, protocol: 'https', weight: 2 },
        { backendId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', port: 80, protocol: 'http', weight: 1 },
      ],
      lbHealthCheck: true, lbHealthPath: '/hc', lbHealthInterval: '15s', lbHealthTimeout: '4s',
    });
    const off = fromService(full); off.lbHealthPath = '  ';
    expect(toUpdatePayload('backends', off)).toMatchObject({ lbHealthCheck: false, lbHealthPath: null, lbHealthInterval: '15s' });
    const sparseOff = fromService(sparse);
    expect(toUpdatePayload('backends', sparseOff)).toMatchObject({ lbHealthCheck: false, lbHealthPath: null, lbHealthInterval: '10s', lbHealthTimeout: '3s' });
  });

  const route = { id: 'r1', domainId: DOM.id, subdomain: '', pathPrefix: null, type: 'HTTP', enabled: false, tlsEnabled: true, websocket: true, stripPrefix: true, passHostHeader: false } as unknown as Route;
  it('detail route payload carries stripPrefix and passHostHeader on create and update (decision 4)', () => {
    const create = toDetailRoutePayload(fromRoute(route), { service: full, domainName: DOM.name }, 'create');
    expect(create).toEqual({
      domainId: DOM.id, subdomain: '@', pathPrefix: '', type: 'HTTP', enabled: false, tlsEnabled: true, websocket: true,
      stripPrefix: true, passHostHeader: false, brandAllErrors: false,
      serviceUrl: 'https://10.0.0.5:8443', serviceName: 'Vaultwarden', serviceId: 'svc-10',
      name: 'alpha.example.test -> Vaultwarden',
    });
    const update = toDetailRoutePayload(fromRoute(route), { service: full }, 'update');
    expect(update).not.toHaveProperty('name');
    expect(update).toMatchObject({ stripPrefix: true, passHostHeader: false });
  });

  it('detail route serviceUrl is empty for a load balancer without backends', () => {
    const lbEmpty = { ...full, backends: [] } as unknown as Service;
    expect(toDetailRoutePayload(fromRoute(route), { service: lbEmpty }, 'update').serviceUrl).toBe('');
  });
});

describe('derivations', () => {
  it('parseTags splits on commas and whitespace and drops empties', () => {
    expect(parseTags(' web,  prod node ,, ')).toEqual(['web', 'prod', 'node']);
    expect(parseTags('')).toEqual([]);
  });
  it('deriveRouteName matches the legacy copies', () => {
    expect(deriveRouteName('@', 'alpha.example.test', 'app')).toBe('alpha.example.test -> app');
    expect(deriveRouteName('api', 'alpha.example.test', 'app')).toBe('api.alpha.example.test -> app');
  });
});
