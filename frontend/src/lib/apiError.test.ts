// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest';
import { AxiosError, AxiosHeaders } from 'axios';
import { getApiErrorMessage } from './apiError';

function axiosErrorWith(data: unknown, status = 400): AxiosError {
  const headers = new AxiosHeaders();
  return new AxiosError('Request failed', 'ERR_BAD_REQUEST', { headers }, undefined, {
    data, status, statusText: 'Bad Request', headers, config: { headers },
  });
}

describe('getApiErrorMessage', () => {
  it('reads the backend "error" field from a typed AxiosError', () => {
    expect(getApiErrorMessage(axiosErrorWith({ error: 'Invalid request body: httpPort' }), 'fallback'))
      .toBe('Invalid request body: httpPort');
  });

  it('accepts a structurally similar plain object (the inline type used across the code)', () => {
    const e = { response: { data: { error: 'Domain not found' } } };
    expect(getApiErrorMessage(e, 'fallback')).toBe('Domain not found');
  });

  it('falls back to "message" when "error" is absent', () => {
    expect(getApiErrorMessage(axiosErrorWith({ message: 'Rate limited' }, 429), 'fallback')).toBe('Rate limited');
  });

  it('returns the fallback for a network error, an HTML body, an empty error or a non-object', () => {
    expect(getApiErrorMessage(new AxiosError('Network Error', 'ERR_NETWORK'), 'fallback')).toBe('fallback');
    expect(getApiErrorMessage(axiosErrorWith('<html>502 Bad Gateway</html>', 502), 'fallback')).toBe('fallback');
    expect(getApiErrorMessage(axiosErrorWith({ error: '   ' }), 'fallback')).toBe('fallback');
    expect(getApiErrorMessage(undefined, 'fallback')).toBe('fallback');
    expect(getApiErrorMessage('boom', 'fallback')).toBe('fallback');
  });
});
