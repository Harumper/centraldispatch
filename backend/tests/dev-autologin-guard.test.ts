/**
 * Night lot 5 — ALLOW_DEV_AUTOLOGIN fail-closed at boot: set with NODE_ENV=production or KEYCLOAK_ENABLED=true
 * the API REFUSES TO START (exit 1, the error names the flag) instead of ignoring it in silence; local dev
 * (not production, Keycloak off) still starts with it and the auto-login still works; unset / false → boots.
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';

const { validateSecrets, devAutoLoginConflict } = await import('../src/config/secrets.js');
const { isDevAutoLoginActive } = await import('../src/middleware/auth.js');

const STRONG = 'k'.repeat(48);
const saved = { ...process.env };
let exitCode: number | null; let errors: string[];

beforeEach(() => {
  exitCode = null; errors = [];
  jest.spyOn(process, 'exit').mockImplementation(((code?: number) => { exitCode = code ?? 0; throw new Error(`exit ${code}`); }) as never);
  jest.spyOn(console, 'error').mockImplementation((...a: unknown[]) => { errors.push(a.map(String).join(' ')); });
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  Object.assign(process.env, { JWT_SECRET: STRONG, ENCRYPTION_KEY: STRONG, SESSION_SECRET: STRONG, KEYCLOAK_CLIENT_SECRET: STRONG, DNS_ADMIN_PASSWORD: 'Xk9#vQ2m!pL7@zR4wT', DATABASE_URL: 'postgresql://u:strongdbpassw0rd@db/x', METRICS_TOKEN: 'm'.repeat(32) });
});
afterEach(() => { jest.restoreAllMocks(); for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved); });
const env = (o: Record<string, string | undefined>) => { for (const [k, v] of Object.entries(o)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };

describe('night lot 5 — ALLOW_DEV_AUTOLOGIN refused where it can never apply', () => {
  it('production + the flag → refuses to start, naming the flag and what to do', () => {
    env({ NODE_ENV: 'production', KEYCLOAK_ENABLED: 'true', ALLOW_DEV_AUTOLOGIN: 'true' });
    expect(() => validateSecrets()).toThrow(/exit 1/);
    expect(exitCode).toBe(1);
    expect(errors.join('\n')).toMatch(/ALLOW_DEV_AUTOLOGIN=true is refused with NODE_ENV=production and KEYCLOAK_ENABLED=true .*remove ALLOW_DEV_AUTOLOGIN/);
  });
  it('Keycloak on (even in development) + the flag → refuses to start', () => {
    env({ NODE_ENV: 'development', KEYCLOAK_ENABLED: 'true', ALLOW_DEV_AUTOLOGIN: 'true' });
    expect(() => validateSecrets()).toThrow(/exit 1/);
    expect(errors.join('\n')).toMatch(/ALLOW_DEV_AUTOLOGIN=true is refused with KEYCLOAK_ENABLED=true/);
  });
  it('local dev (not production, Keycloak off) + the flag → boots, and the auto-login works as before', () => {
    env({ NODE_ENV: 'development', KEYCLOAK_ENABLED: 'false', ALLOW_DEV_AUTOLOGIN: 'true' });
    expect(() => validateSecrets()).not.toThrow();
    expect([exitCode, isDevAutoLoginActive()]).toEqual([null, true]);
  });
  it('the flag unset or false → boots (production included), no auto-login', () => {
    for (const flag of [undefined, 'false']) {
      env({ NODE_ENV: 'production', KEYCLOAK_ENABLED: 'true', ALLOW_DEV_AUTOLOGIN: flag });
      expect(() => validateSecrets()).not.toThrow();
      expect([exitCode, isDevAutoLoginActive()]).toEqual([null, false]);
    }
  });
  it('the pure rule', () => {
    expect(devAutoLoginConflict({ ALLOW_DEV_AUTOLOGIN: 'true', NODE_ENV: 'production' })).toMatch(/NODE_ENV=production/);
    expect(devAutoLoginConflict({ ALLOW_DEV_AUTOLOGIN: 'true', NODE_ENV: 'development', KEYCLOAK_ENABLED: 'false' })).toBeNull();
    expect(devAutoLoginConflict({ ALLOW_DEV_AUTOLOGIN: 'false', NODE_ENV: 'production' })).toBeNull();
  });
});
