// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Delegation refusals in the user's language: every BACKEND_* code the API sends has its FR and EN message; an unknown
 * BACKEND_* code gets the generic localized one (never the raw English text); any other error is left as it is; the
 * axios error handler applies it at the source, so getApiErrorMessage and inline readers both show it.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import i18n from '../i18n';
import { BACKEND_ERROR_CODES, backendErrorKey, localizeApiError } from './apiErrorCodes';
import { createResponseErrorHandler } from '../services/apiInterceptors';
import { getApiErrorMessage } from './apiError';

const refusal = (code: string, error = 'Server text in English') => ({ response: { status: 403, data: { code, error } } });
const t = (k: string) => i18n.t(k);

describe('BACKEND_* refusals, localized', () => {
  beforeEach(async () => { await i18n.changeLanguage('en'); });

  it('every code has a distinct FR and EN message — never the key, never the server text', async () => {
    for (const lng of ['fr', 'en']) {
      await i18n.changeLanguage(lng);
      const texts = BACKEND_ERROR_CODES.map((code) => { const e = refusal(code); localizeApiError(e, t); return e.response.data.error; });
      for (const text of texts) expect(text).not.toMatch(/^backends:|Server text/);
      expect(new Set(texts).size).toBe(BACKEND_ERROR_CODES.length);
    }
  });

  it('the messages say what H says (FR and EN)', async () => {
    const say = (code: string) => { const e = refusal(code); localizeApiError(e, t); return e.response.data.error; };
    expect(say('BACKEND_CREATE_FORBIDDEN')).toContain('needs the right to add hosts');
    expect(say('BACKEND_LOCKED')).toContain('managed by the administrator');
    await i18n.changeLanguage('fr');
    expect(say('BACKEND_CREATE_FORBIDDEN')).toContain('demande le droit d\'ajouter des hôtes');
    expect(say('BACKEND_HOST_UNAVAILABLE')).toBe('Cet hôte est déjà utilisé hors de votre périmètre.');
  });

  it('an unknown BACKEND_* code: the generic localized message; the server text kept aside', async () => {
    await i18n.changeLanguage('fr');
    const e = refusal('BACKEND_SOMETHING_NEW');
    localizeApiError(e, t);
    expect(e.response.data).toEqual({ code: 'BACKEND_SOMETHING_NEW', error: 'L\'action sur ce backend a été refusée.', serverError: 'Server text in English' });
  });

  it('any other error is untouched; applied once only', () => {
    const other = refusal('SHARED_CREDENTIAL_FORBIDDEN', 'Kept');
    localizeApiError(other, t);
    expect(other.response.data).toEqual({ code: 'SHARED_CREDENTIAL_FORBIDDEN', error: 'Kept' });
    expect(backendErrorKey(undefined)).toBeNull();
    const e = refusal('BACKEND_LOCKED');
    localizeApiError(e, t); localizeApiError(e, () => 'twice');
    expect((e.response.data as { serverError?: string }).serverError).toBe('Server text in English');
    for (const bad of [null, {}, { response: { data: 'html page' } }]) expect(() => localizeApiError(bad, t)).not.toThrow();
  });

  it('the axios error handler localizes at the source: getApiErrorMessage and an inline reader see it', async () => {
    await i18n.changeLanguage('fr');
    const e = refusal('BACKEND_CREATE_FORBIDDEN');
    await expect(createResponseErrorHandler({ translate: t, currentPath: () => '/backends/x', navigate: () => {} })(e)).rejects.toBe(e);
    expect(getApiErrorMessage(e, 'fallback')).toContain('demande le droit d\'ajouter des hôtes');
    expect(e.response.data.error).toContain('demande le droit d\'ajouter des hôtes');
  });
});
