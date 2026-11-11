// SPDX-License-Identifier: AGPL-3.0-or-later
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup, configure } from '@testing-library/react';

// findBy* / waitFor give up after 1 s by default: under load (the full suite three times in parallel, the
// backend suite beside it) a role query re-run on every poll overran it (TlsAxisA, BackendGrantsSection).
// 5 s, well under the 15 s testTimeout (vitest.config.ts): a real absence still fails, just later.
configure({ asyncUtilTimeout: 5_000 });

// Reset DOM between tests so they don't share state.
afterEach(() => {
  cleanup();
});

// Stub matchMedia for components that read it (Tailwind / responsive hooks)
if (typeof window !== 'undefined' && !window.matchMedia) {
  window.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
}
