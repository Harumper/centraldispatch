// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The solid danger fill is a token (index.css `--color-danger-solid` + `btn-danger`), not a palette class: the
 * destructive buttons (DangerZone, the Master TLS switch confirm, the HA edge-recreate confirm) use it, none keeps a
 * raw bg-red-*. The ee file is checked when present (the core build has no src/ee). (index.css itself is not readable
 * here — vitest stubs CSS — the compiled utility is checked on the served stylesheet.)
 */
import { describe, it, expect } from 'vitest';

const SOURCES = import.meta.glob(['/src/components/DangerZone.tsx', '/src/pages/settings/certManager/SwitchConfirm.tsx', '/src/ee/masterHa/HaStatusSection.tsx'],
  { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('solid danger token', () => {
  it('the core destructive buttons are present in the scan', () => {
    expect(SOURCES['/src/components/DangerZone.tsx']).toBeTruthy();
    expect(SOURCES['/src/pages/settings/certManager/SwitchConfirm.tsx']).toBeTruthy();
  });
  it.each(Object.keys(SOURCES))('%s uses btn-danger and no raw bg-red-*', (file) => {
    expect(SOURCES[file]).toContain('btn-danger');
    expect(SOURCES[file].match(/\bbg-red-\d/g) ?? []).toEqual([]);
  });
});
