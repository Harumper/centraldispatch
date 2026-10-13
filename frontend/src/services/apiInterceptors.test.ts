// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi } from 'vitest';
import { loginRedirectFor, createResponseErrorHandler } from './apiInterceptors';

const err = (status: number, data?: unknown) => ({ response: { status, data } });

describe('loginRedirectFor', () => {
  it('401 → /login (unchanged)', () => {
    expect(loginRedirectFor(err(401, { error: 'Not authenticated' }))).toBe('/login');
  });

  it('403 ACCOUNT_INACTIVE → /login with a reason derived from the account status', () => {
    expect(loginRedirectFor(err(403, { error: 'Account is inactive', code: 'ACCOUNT_INACTIVE', status: 'INACTIVE' })))
      .toBe('/login?reason=inactive');
    expect(loginRedirectFor(err(403, { error: 'Account pending approval', code: 'ACCOUNT_INACTIVE', status: 'PENDING' })))
      .toBe('/login?reason=pending');
  });

  it('403 permission denied → no redirect (left to the caller)', () => {
    expect(loginRedirectFor(err(403, { error: 'Insufficient permissions', code: 'FORBIDDEN' }))).toBeNull();
    expect(loginRedirectFor(err(403, { error: 'Forbidden' }))).toBeNull();
  });

  it('other statuses and network errors → no redirect', () => {
    expect(loginRedirectFor(err(400, { error: 'Invalid request body' }))).toBeNull();
    expect(loginRedirectFor(err(500))).toBeNull();
    expect(loginRedirectFor(new Error('Network Error'))).toBeNull();
    expect(loginRedirectFor(undefined)).toBeNull();
  });
});

describe('createResponseErrorHandler', () => {
  const setup = (path = '/containers') => {
    const purge = vi.fn(); const navigate = vi.fn();
    return { purge, navigate, handler: createResponseErrorHandler({ purge, navigate, currentPath: () => path }) };
  };

  it('429 → "slow down" notification (throttled), NEVER a purge/redirect — the lockout fix', async () => {
    const purge = vi.fn(); const navigate = vi.fn(); const onRateLimited = vi.fn();
    let t = 0;
    const handler = createResponseErrorHandler({ purge, navigate, currentPath: () => '/canvas', onRateLimited, now: () => t });
    const err = { response: { status: 429, data: { code: 'RATE_LIMITED' } } };
    await expect(handler(err)).rejects.toBe(err);
    t = 5_000; // within the throttle window: no second toast
    await expect(handler(err)).rejects.toBe(err);
    expect(onRateLimited).toHaveBeenCalledTimes(1);
    t = 20_000; // window elapsed: notified again
    await expect(handler(err)).rejects.toBe(err);
    expect(onRateLimited).toHaveBeenCalledTimes(2);
    expect(purge).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('403 ACCOUNT_INACTIVE purges the local auth state, redirects with the reason and still rejects', async () => {
    const { purge, navigate, handler } = setup();
    const e = err(403, { code: 'ACCOUNT_INACTIVE', status: 'INACTIVE' });
    await expect(handler(e)).rejects.toBe(e);
    expect(purge).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/login?reason=inactive');
  });

  it('403 permission denied rejects without purge nor redirect', async () => {
    const { purge, navigate, handler } = setup();
    const e = err(403, { error: 'Insufficient permissions' });
    await expect(handler(e)).rejects.toBe(e);
    expect(purge).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('401 redirects to /login, except when already on the login page', async () => {
    const a = setup();
    await expect(a.handler(err(401))).rejects.toBeTruthy();
    expect(a.navigate).toHaveBeenCalledWith('/login');
    const b = setup('/login');
    await expect(b.handler(err(401))).rejects.toBeTruthy();
    expect(b.navigate).not.toHaveBeenCalled();
    expect(b.purge).not.toHaveBeenCalled();
  });

  it('403 PASSWORD_CHANGE_REQUIRED → account tab, no purge, still rejects; no loop when already on /settings', async () => {
    const a = setup();
    const e = err(403, { code: 'PASSWORD_CHANGE_REQUIRED' });
    await expect(a.handler(e)).rejects.toBe(e);
    expect(a.navigate).toHaveBeenCalledWith('/settings?tab=account');
    expect(a.purge).not.toHaveBeenCalled();
    const b = setup('/settings');
    await expect(b.handler(e)).rejects.toBe(e);
    expect(b.navigate).not.toHaveBeenCalled();
    // Settings refonte lot 1: the sections are sub-routes — none of them may loop (a full navigation each time)
    for (const path of ['/settings/account', '/settings/general']) {
      const c = setup(path);
      await expect(c.handler(e)).rejects.toBe(e);
      expect(c.navigate).not.toHaveBeenCalled();
    }
    const d = setup('/settingsx'); // not a settings path: still sent to the account section
    await expect(d.handler(e)).rejects.toBe(e);
    expect(d.navigate).toHaveBeenCalledWith('/settings?tab=account');
  });
});
