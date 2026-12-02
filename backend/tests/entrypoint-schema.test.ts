// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Regression tests for the EntryPoint Zod schemas — pins the REAL payload the
 * EntryPointsModal form sends (see invalid-request-body pattern: .strict()
 * schemas must never drift from the forms).
 */
import { describe, it, expect } from '@jest/globals';
import { CreateEntryPointSchema, UpdateEntryPointSchema } from '../src/schemas/traefikEntryPoint.js';

const modalPayload = {
  name: 'websecure', port: 443, transport: 'TCP', routingMode: 'HTTPS',
  tlsEnabled: true, certResolver: 'letsencrypt', proxyProtocol: false,
  forwardedHeaders: true,
  readTimeoutSec: 600, writeTimeoutSec: 0, idleTimeoutSec: 180,
  description: null,
};

describe('CreateEntryPointSchema', () => {
  it('accepts the full EntryPointsModal payload with timeouts', () => {
    expect(CreateEntryPointSchema.safeParse(modalPayload).success).toBe(true);
  });

  it('accepts a payload without timeouts (DB defaults apply)', () => {
    const { readTimeoutSec, writeTimeoutSec, idleTimeoutSec, ...rest } = modalPayload;
    expect(CreateEntryPointSchema.safeParse(rest).success).toBe(true);
  });

  it('accepts 0 (unlimited) and rejects negatives and >24h', () => {
    expect(UpdateEntryPointSchema.safeParse({ readTimeoutSec: 0 }).success).toBe(true);
    expect(UpdateEntryPointSchema.safeParse({ readTimeoutSec: -1 }).success).toBe(false);
    expect(UpdateEntryPointSchema.safeParse({ readTimeoutSec: 86401 }).success).toBe(false);
    expect(UpdateEntryPointSchema.safeParse({ readTimeoutSec: 3.5 }).success).toBe(false);
  });
});
