// SPDX-License-Identifier: AGPL-3.0-or-later
/** U2 — shared wording for dependency-aware deletion and for the API's standard 409 body. */
import { describe, it, expect } from 'vitest';
import { deletionMessage, describeDependencyError } from './deletionImpact';
import { getApiErrorMessage } from './apiError';

describe('deletionMessage', () => {
  it('lists non-zero impacts with singular/plural, notes, and the footer', () => {
    const m = deletionMessage({ intro: 'Delete "x"?', impacts: [
      { count: 2, singular: 'route', effect: 'will be deleted' },
      { count: 0, singular: 'DNS record', effect: 'will be deleted' },
      { count: 1, singular: 'DynHost configuration', effect: 'will be deleted' },
    ], notes: ['The internal DNS zone is kept.'] });
    expect(m).toBe('Delete "x"?\n\n• 2 routes will be deleted\n• 1 DynHost configuration will be deleted\n• The internal DNS zone is kept.\n\nThis cannot be undone.');
    expect(deletionMessage({ intro: 'Delete "y"?' })).toBe('Delete "y"?\n\nThis cannot be undone.');
  });
});

describe('describeDependencyError / getApiErrorMessage', () => {
  const err = { response: { status: 409, data: { error: 'Cannot delete credential "hub": still referenced by 1 ACME hub, 2 domains', code: 'HAS_DEPENDENCIES', dependencies: [
    { kind: 'ACME hub', count: 1, items: [{ name: 'Settings → ACME emission credential' }], hint: 'Select another emission credential first.' },
    { kind: 'domains', count: 2, items: [{ id: 'a', name: 'a.fr' }, { id: 'b', name: 'b.fr' }] },
  ] } } };
  it('formats the standard 409 with counts, names and hints; other errors fall through', () => {
    const m = describeDependencyError(err)!;
    expect(m).toContain('1 ACME hub (Settings → ACME emission credential) — Select another emission credential first.');
    expect(m).toContain('2 domains (a.fr, b.fr)');
    expect(getApiErrorMessage(err, 'fallback')).toBe(m);
    expect(describeDependencyError({ response: { data: { error: 'nope' } } })).toBeNull();
    expect(getApiErrorMessage({ response: { data: { error: 'nope' } } }, 'fallback')).toBe('nope');
  });
});
