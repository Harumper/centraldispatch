/**
 * Lot D2 (5c) — DNS_ADMIN_PASSWORD joins the startup secret guard: production
 * refuses to boot when it is missing or a known weak value ('admin'), dev warns.
 * Existing rules (JWT/ENCRYPTION/SESSION) are exercised alongside.
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';

const { validateSecrets } = await import('../src/config/secrets.js');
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
