// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings › Certificates on the socle — no palette colour left in its views (they ignore the theme): every colour a
 * token. The one exception is the solid danger fill of the switch's confirm button (CLAUDE.md « Buttons danger »,
 * the same as DangerZone's) — white text on a solid fill reads in every theme.
 */
import { describe, it, expect } from 'vitest';

const SOURCES = {
  ...import.meta.glob(['./Acme*.tsx', './CertificatesSection.tsx', './Maintenance*.tsx', './CertSweepNow.tsx', './certManager/*.tsx', '!./**/*.test.tsx'],
    { query: '?raw', import: 'default', eager: true }),
} as Record<string, string>;
const PALETTE = /\b(?:text|bg|border|ring|from|to|divide|fill|stroke)-(?:red|green|yellow|amber|orange|emerald|lime|blue|cyan|sky|teal|indigo|violet|purple|pink|rose|gray|slate|zinc|neutral|stone)-\d/g;
const SOLID_DANGER = /(?:hover:)?bg-red-[67]00/g;

describe('Settings › Certificates — tokens only', () => {
  it('the views scanned are the moved ones (Emission, Engine, Master TLS, Monitoring)', () => {
    for (const f of ['./AcmeSection.tsx', './AcmeHubSettings.tsx', './AcmeServerSelector.tsx', './certManager/CertManagerSection.tsx', './certManager/MasterTlsPanel.tsx', './MaintenanceSection.tsx']) expect(SOURCES[f]).toBeTruthy();
  });
  it.each(Object.keys(SOURCES))('%s has no palette colour', (file) => {
    expect(SOURCES[file].replace(SOLID_DANGER, '').match(PALETTE) ?? []).toEqual([]);
  });
});
