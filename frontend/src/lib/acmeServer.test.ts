// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest';
import { acmeServerPreset, isStagingServer, ACME_PRODUCTION, ACME_STAGING } from './acmeServer';

describe('acmeServer', () => {
  it('preset detection: empty/production → production, staging → staging, anything else → custom', () => {
    expect(acmeServerPreset(undefined)).toBe('production');
    expect(acmeServerPreset(ACME_PRODUCTION)).toBe('production');
    expect(acmeServerPreset(ACME_STAGING)).toBe('staging');
    expect(acmeServerPreset('https://ca.internal/acme/directory')).toBe('custom');
  });
  it('isStagingServer matches any acme-staging directory only', () => {
    expect(isStagingServer(ACME_STAGING)).toBe(true);
    expect(isStagingServer('https://acme-staging-v03.api.letsencrypt.org/directory')).toBe(true);
    expect(isStagingServer(ACME_PRODUCTION)).toBe(false);
    expect(isStagingServer(null)).toBe(false);
  });
});
