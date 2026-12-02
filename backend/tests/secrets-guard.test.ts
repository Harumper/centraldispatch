// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot D2 (5c) — DNS_ADMIN_PASSWORD joins the startup secret guard: production
 * refuses to boot when it is missing or a known weak value ('admin'), dev warns.
 * Existing rules (JWT/ENCRYPTION/SESSION) are exercised alongside.
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';

const { validateSecrets, isLocalAuthEnabled } = await import('../src/config/secrets.js');
const STRONG = 'k'.repeat(48);
const saved = { ...process.env };
let exitCode: number | null; let errors: string[]; let warnings: string[];

beforeEach(() => {
  exitCode = null; errors = []; warnings = [];
  jest.spyOn(process, 'exit').mockImplementation(((code?: number) => { exitCode = code ?? 0; throw new Error(`exit ${code}`); }) as never);
  jest.spyOn(console, 'error').mockImplementation((...a: unknown[]) => { errors.push(a.map(String).join(' ')); });
  jest.spyOn(console, 'warn').mockImplementation((...a: unknown[]) => { warnings.push(a.map(String).join(' ')); });
  Object.assign(process.env, { NODE_ENV: 'production', JWT_SECRET: STRONG, ENCRYPTION_KEY: STRONG, SESSION_SECRET: STRONG, KEYCLOAK_ENABLED: 'true', KEYCLOAK_CLIENT_SECRET: STRONG, DATABASE_URL: 'postgresql://u:strongdbpassw0rd@db/x' });
});
afterEach(() => { jest.restoreAllMocks(); for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved); });

describe('DNS_ADMIN_PASSWORD guard', () => {
  it('prod + default "admin" → refuses to start, naming the variable', () => {
    process.env.DNS_ADMIN_PASSWORD = 'admin';
    expect(() => validateSecrets()).toThrow(/exit 1/);
    expect(exitCode).toBe(1);
    expect(errors.join('\n')).toMatch(/DNS_ADMIN_PASSWORD.*(too short|weak)/);
  });
  it('prod + missing → refuses to start', () => {
    delete process.env.DNS_ADMIN_PASSWORD;
    expect(() => validateSecrets()).toThrow(/exit 1/);
    expect(errors.join('\n')).toMatch(/DNS_ADMIN_PASSWORD is not set/);
  });
  it('prod + real password → boots', () => {
    process.env.DNS_ADMIN_PASSWORD = 'Xk9#vQ2m!pL7@zR4wT';
    expect(() => validateSecrets()).not.toThrow();
    expect(exitCode).toBeNull();
    expect(errors).toEqual([]);
  });
  it('dev + "admin" → warning only', () => {
    process.env.NODE_ENV = 'development';
    process.env.DNS_ADMIN_PASSWORD = 'admin';
    expect(() => validateSecrets()).not.toThrow();
    expect(warnings.join('\n')).toMatch(/DNS_ADMIN_PASSWORD/);
  });
});

describe('LOCAL_AUTH_ENABLED (local-auth foundations)', () => {
  it('unset → on when Keycloak is off, off when Keycloak is on', () => {
    delete process.env.LOCAL_AUTH_ENABLED;
    process.env.KEYCLOAK_ENABLED = 'false';
    expect(isLocalAuthEnabled()).toBe(true);
    process.env.KEYCLOAK_ENABLED = 'true';
    expect(isLocalAuthEnabled()).toBe(false);
    process.env.LOCAL_AUTH_ENABLED = '';
    expect(isLocalAuthEnabled()).toBe(false);
  });
  it('explicit value wins over the Keycloak-derived default (coexistence allowed)', () => {
    process.env.KEYCLOAK_ENABLED = 'true'; process.env.LOCAL_AUTH_ENABLED = 'true';
    expect(isLocalAuthEnabled()).toBe(true);
    process.env.KEYCLOAK_ENABLED = 'false'; process.env.LOCAL_AUTH_ENABLED = 'false';
    expect(isLocalAuthEnabled()).toBe(false);
  });
  it('prod guard: local auth counts as a real backend → no "only the emergency account" warning', () => {
    Object.assign(process.env, { KEYCLOAK_ENABLED: 'false', LOCAL_AUTH_ENABLED: 'true', DNS_ADMIN_PASSWORD: STRONG });
    delete process.env.KEYCLOAK_CLIENT_SECRET;
    expect(() => validateSecrets()).not.toThrow();
    expect(warnings.some(w => /emergency account/.test(w))).toBe(false);
  });
  it('prod guard: both backends off → warns, names both flags, still boots (emergency account path)', () => {
    Object.assign(process.env, { KEYCLOAK_ENABLED: 'false', LOCAL_AUTH_ENABLED: 'false', DNS_ADMIN_PASSWORD: STRONG });
    delete process.env.KEYCLOAK_CLIENT_SECRET;
    expect(() => validateSecrets()).not.toThrow();
    const w = warnings.find(x => /emergency account/.test(x));
    expect(w).toMatch(/LOCAL_AUTH_ENABLED/);
    expect(w).toMatch(/KEYCLOAK_ENABLED/);
  });
});
