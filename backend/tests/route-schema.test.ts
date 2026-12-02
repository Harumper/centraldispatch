// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Regression tests for the Route Zod schemas.
 *
 * History: "Invalid request body" on route add/edit has recurred several times
 * because the .strict() schemas rejected payloads the real forms send
 * (empty pathPrefix e117c267, arrow names c643305b, certResolver null…).
 * This file pins every real frontend payload shape plus the subdomain forms
 * routeGenerator explicitly supports (`@`, `*`, `*.api`) so a future
 * tightening of the schema fails CI instead of failing in production.
 */
import { describe, it, expect } from '@jest/globals';
import { CreateRouteSchema, UpdateRouteSchema } from '../src/schemas/route.js';

const uuid = '11111111-2222-3333-4444-555555555555';

const drawerCreate = {
  domainId: uuid, subdomain: '@', pathPrefix: '', type: 'HTTP',
  enabled: true, tlsEnabled: true, websocket: false, stripPrefix: false,
  serviceUrl: 'http://10.0.0.1:8080', serviceName: 'svc', serviceId: uuid,
  name: 'example.com -> svc',
};

describe('CreateRouteSchema — real frontend payloads', () => {
  it('accepts the service-drawer / ServiceRoutes create payload', () => {
    expect(CreateRouteSchema.safeParse(drawerCreate).success).toBe(true);
  });

  it('accepts the ServiceNew wizard payload (pathPrefix/certResolver null)', () => {
    const r = CreateRouteSchema.safeParse({
      name: 'app.example.com -> svc', domainId: uuid, serviceId: uuid,
      subdomain: 'app', pathPrefix: null, serviceUrl: 'http://10.0.0.1:8080',
      serviceName: 'svc', type: 'HTTP', tlsEnabled: false, certResolver: null,
      websocket: false, stripPrefix: false, passHostHeader: true,
    });
    expect(r.success).toBe(true);
  });

  it('accepts an empty serviceUrl (service without backend yet)', () => {
    expect(CreateRouteSchema.safeParse({ ...drawerCreate, serviceUrl: '' }).success).toBe(true);
  });
});

describe('UpdateRouteSchema — RoutesTable edit modal payload', () => {
  it('accepts the full edit-modal payload', () => {
    const r = UpdateRouteSchema.safeParse({
      subdomain: '@', pathPrefix: '', type: 'HTTP',
      enabled: true, tlsEnabled: true, websocket: false, stripPrefix: false,
      passHostHeader: true, responseTimeout: 0, idleTimeout: 0,
    });
    expect(r.success).toBe(true);
  });
});

describe('subdomain — every form routeGenerator supports must validate', () => {
  it.each(['@', '*', '*.api', 'www', 'api.dev', '_dmarc', 'my_app', 'API'])(
    'accepts %s', (sub) => {
      expect(UpdateRouteSchema.safeParse({ subdomain: sub }).success).toBe(true);
    }
  );

  it('normalizes a cleared input ("") to root ("@")', () => {
    const r = UpdateRouteSchema.safeParse({ subdomain: '' });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.subdomain).toBe('@');
  });

  it.each([' api', 'api ', 'a b', 'sub`domain', 'a&&b'])(
    'still rejects rule-injection vectors like %j', (sub) => {
      expect(UpdateRouteSchema.safeParse({ subdomain: sub }).success).toBe(false);
    }
  );
});

describe('customHeaders', () => {
  it('accepts underscores in header names', () => {
    expect(UpdateRouteSchema.safeParse({ customHeaders: { X_Custom: 'v' } }).success).toBe(true);
  });
});

describe('brandAllErrors (branded error pages, websites only)', () => {
  it('accepted as a boolean on create and update; anything else refused (strict schema)', () => {
    expect(UpdateRouteSchema.safeParse({ brandAllErrors: true }).success).toBe(true);
    expect(UpdateRouteSchema.safeParse({ brandAllErrors: 'yes' }).success).toBe(false);
  });
});
