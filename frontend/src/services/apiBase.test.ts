// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest';
import { resolveApiBase, apiUrl } from './apiBase';

describe('apiBase', () => {
  it('defaults to the relative /api (same origin, proxied by nginx or Vite)', () => {
    expect(resolveApiBase(undefined)).toBe('/api');
    expect(resolveApiBase('')).toBe('/api');
  });
  it('VITE_API_URL stays an explicit override (dev compose), trailing slashes trimmed', () => {
    expect(resolveApiBase('http://host:23000')).toBe('http://host:23000/api');
    expect(resolveApiBase('http://host:23000/')).toBe('http://host:23000/api');
  });
  it('builds API URLs without doubling slashes and never hard-codes a host or port', () => {
    expect(apiUrl('/traefik/events', '/api')).toBe('/api/traefik/events');
    expect(apiUrl('auth/emergency-login', '/api')).toBe('/api/auth/emergency-login');
    expect(apiUrl('/x', resolveApiBase(undefined))).not.toMatch(/23000|https?:\/\//);
  });
});
