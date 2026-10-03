// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest';
import { loginErrorMessage, callbackErrorKey, reasonKey } from './loginErrors';

const resp = (status: number, data: Record<string, unknown>) => ({ response: { status, data } });

describe('loginErrorMessage', () => {
  it('maps the API codes to auth:errors keys, unknown ones to generic', () => {
    expect(loginErrorMessage(resp(401, { code: 'INVALID_CREDENTIALS' }))).toEqual({ key: 'auth:errors.INVALID_CREDENTIALS' });
    expect(loginErrorMessage(resp(401, { code: 'NOT_LOCAL_ACCOUNT' }))).toEqual({ key: 'auth:errors.NOT_LOCAL_ACCOUNT' });
    expect(loginErrorMessage(resp(403, { code: 'LOCAL_AUTH_DISABLED' }))).toEqual({ key: 'auth:errors.LOCAL_AUTH_DISABLED' });
    expect(loginErrorMessage(resp(401, { code: 'SOMETHING_ELSE' }))).toEqual({ key: 'auth:errors.generic' });
    expect(loginErrorMessage(resp(500, {}))).toEqual({ key: 'auth:errors.generic' });
  });
  it('429 from the auth rate limiter → RATE_LIMITED; no response (network) → generic', () => {
    expect(loginErrorMessage(resp(429, { error: 'Too many' }))).toEqual({ key: 'auth:errors.RATE_LIMITED' });
    expect(loginErrorMessage(new Error('Network Error'))).toEqual({ key: 'auth:errors.generic' });
  });
  it('ACCOUNT_LOCKED carries the formatted unlock time, or the dateless variant', () => {
    const m = loginErrorMessage(resp(401, { code: 'ACCOUNT_LOCKED', lockedUntil: '2026-10-02T21:30:00.000Z' }));
    expect(m.key).toBe('auth:errors.ACCOUNT_LOCKED');
    expect(m.params?.until).toMatch(/2026|02/);
    expect(loginErrorMessage(resp(401, { code: 'ACCOUNT_LOCKED' }))).toEqual({ key: 'auth:errors.ACCOUNT_LOCKED_NO_DATE' });
  });
});

describe('query-param banners', () => {
  it('callback errors: known → own key, unknown → default, absent → null', () => {
    expect(callbackErrorKey('session_lost')).toBe('auth:callbackErrors.session_lost');
    // Lot B refusals each get their own explanation
    for (const c of ['email_unverified', 'account_conflict', 'email_missing']) expect(callbackErrorKey(c)).toBe(`auth:callbackErrors.${c}`);
    expect(callbackErrorKey('auth_failed')).toBe('auth:callbackErrors.default');
    expect(callbackErrorKey(null)).toBeNull();
  });
  it('reasons: only inactive / pending', () => {
    expect(reasonKey('pending')).toBe('auth:reasons.pending');
    expect(reasonKey('weird')).toBeNull();
  });
});
