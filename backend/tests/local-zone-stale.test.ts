// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Split-DNS S3 — localZoneNames({ staleOnError }) reuses the last successfully fetched zone
 * list when Technitium errors (config generation must not fail open), while the default
 * (domain pages) still reads false everywhere.
 */
import { describe, it, expect, jest } from '@jest/globals';

const listZones = jest.fn<() => Promise<Array<{ name: string }>>>();
jest.unstable_mockModule('../src/services/dnsService.js', () => ({ default: { listZones } }));
const { localZoneNames } = await import('../src/services/dns/localZoneMarker.js');

describe('localZoneNames stale fallback', () => {
  it('before any success: error → empty, with or without staleOnError', async () => {
    listZones.mockRejectedValue(new Error('ECONNREFUSED'));
    expect((await localZoneNames({ staleOnError: true })).size).toBe(0);
    expect((await localZoneNames()).size).toBe(0);
  });

  it('after a success: error → last known list with staleOnError, empty without', async () => {
    listZones.mockResolvedValue([{ name: 'LAB.example.fr' }, { name: 'nas.lan' }]);
    expect(await localZoneNames()).toEqual(new Set(['lab.example.fr', 'nas.lan']));
    listZones.mockRejectedValue(new Error('timeout'));
    expect(await localZoneNames({ staleOnError: true })).toEqual(new Set(['lab.example.fr', 'nas.lan']));
    expect((await localZoneNames()).size).toBe(0);
  });

  it('a later success replaces the stale list (returned sets are copies)', async () => {
    listZones.mockResolvedValue([{ name: 'other.zone' }]);
    const fresh = await localZoneNames();
    fresh.add('mutated');
    listZones.mockRejectedValue(new Error('down'));
    expect(await localZoneNames({ staleOnError: true })).toEqual(new Set(['other.zone']));
  });
});
