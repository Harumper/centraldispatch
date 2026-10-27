// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot agent-2 — the agent screens use theme tokens only: no palette tint with opacity (`bg-primary-500/20` and kind,
 * banned by CLAUDE.md — the same in every theme, unreadable in the light one). The palette ratchet leaves the primary
 * scale alone; this guard covers it for the agent screens.
 */
import { describe, it, expect } from 'vitest';

const SOURCES = import.meta.glob(['/src/ee/agent/*.tsx', '!/src/ee/agent/*.test.tsx'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('agent screens — theme tokens', () => {
  it('no palette tint with opacity in any agent screen (the agent page chip is the cat-agent token)', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(5);
    const found = Object.entries(SOURCES).flatMap(([f, s]) => (s.match(/\b(bg|text|border)-[a-z]+-\d{2,3}\/\d+/g) ?? []).map((m) => `${f}: ${m}`));
    expect(found).toEqual([]);
    expect(SOURCES['/src/ee/agent/AgentPage.tsx']).toContain('bg-cat-agent-badge');
  });
});
