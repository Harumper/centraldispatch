// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest';
import { defaultValues } from './serviceFormModel';
import { validateGroups, routeSchema } from './serviceFormSchema';

const UUID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function valid() {
  const v = defaultValues();
  v.service.name = 'alpha';
  v.service.backends = [{ backendId: UUID, host: '', port: 3000, protocol: 'http', weight: 1 }];
  return v;
}

describe('validateGroups — happy path', () => {
  it('a filled creation form passes every group', () => {
    const res = validateGroups(valid(), ['identity', 'backends', 'loadBalancer', 'healthCheck', 'monitoring', 'route', 'routeOptions']);
    expect(res).toEqual({ ok: true, errors: {} });
  });

  it('a Quick IP row (host, no backendId) is accepted', () => {
    const v = valid(); v.service.backends = [{ backendId: null, host: '10.0.0.9', port: 443, protocol: 'https', weight: 1, ephemeral: true }];
    expect(validateGroups(v, ['backends']).ok).toBe(true);
  });
});

describe('validateGroups — one group at a time (wizard steps)', () => {
  it('identity: name is required and constrained like the backend Identifier', () => {
    const v = valid(); v.service.name = '';
    expect(validateGroups(v, ['identity']).errors['service.name']).toBe('required');
    v.service.name = 'bad/name';
    expect(validateGroups(v, ['identity']).errors['service.name']).toMatch(/letters/);
    v.service.name = 'ok'; v.service.tags = 'web, bad tag!';
    expect(validateGroups(v, ['identity']).errors['service.tags']).toMatch(/tags/);
  });

  it('backends: at least one usable row, host or backend per row, port range', () => {
    const v = valid();
    v.service.backends = [{ backendId: null, host: '   ', port: 80, protocol: 'http', weight: 1 }];
    const r1 = validateGroups(v, ['backends']);
    expect(r1.ok).toBe(false);
    expect(r1.errors['service.backends.0.host']).toMatch(/backend or type a host/);
    v.service.backends = [{ backendId: UUID, host: '', port: 70000, protocol: 'http', weight: 1 }];
    expect(validateGroups(v, ['backends']).errors['service.backends.0.port']).toBeDefined();
  });

  it('healthCheck: durations must look like 10s / 500ms, health path must start with /', () => {
    const v = valid(); v.service.lbHealthInterval = 'ten'; v.service.lbHealthPath = 'health';
    const r = validateGroups(v, ['healthCheck']);
    expect(r.errors['service.lbHealthInterval']).toMatch(/10s/);
    expect(r.errors['service.lbHealthPath']).toBeDefined();
    v.service.lbHealthInterval = '10s'; v.service.lbHealthPath = '';
    expect(validateGroups(v, ['healthCheck']).ok).toBe(true);
  });

  it('monitoring: interval bounded 10..3600 like the backend', () => {
    const v = valid(); v.service.healthCheckInterval = 5;
    expect(validateGroups(v, ['monitoring']).errors['service.healthCheckInterval']).toBeDefined();
  });

  it('route: empty domain means "no route" and is allowed; a bad subdomain or path is not', () => {
    const v = valid();
    expect(validateGroups(v, ['route']).ok).toBe(true);
    v.route.domainId = UUID; v.route.subdomain = 'api'; v.route.pathPrefix = 'v1';
    expect(validateGroups(v, ['route']).errors['route.pathPrefix']).toMatch(/start with \//);
    v.route.pathPrefix = '/v1/../x';
    expect(validateGroups(v, ['route']).errors['route.pathPrefix']).toMatch(/\.\./);
    v.route.pathPrefix = ''; v.route.subdomain = 'bad label!';
    expect(validateGroups(v, ['route']).errors['route.subdomain']).toBeDefined();
  });

  it('route: an empty subdomain is normalised to @ (backend preprocess mirrored)', () => {
    const parsed = routeSchema.parse({ domainId: '', subdomain: '', pathPrefix: '', type: 'HTTP' });
    expect(parsed.subdomain).toBe('@');
  });

  it('errors from several groups are merged, keyed by part.field', () => {
    const v = valid(); v.service.name = ''; v.route.pathPrefix = 'nope';
    const r = validateGroups(v, ['identity', 'route']);
    expect(Object.keys(r.errors).sort()).toEqual(['route.pathPrefix', 'service.name']);
  });
});
