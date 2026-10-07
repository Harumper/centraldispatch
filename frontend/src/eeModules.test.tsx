// SPDX-License-Identifier: AGPL-3.0-or-later
/** Open-core E1-b — the front registry: a Pro screen loads when its module is present and renders nothing (no error) when absent. */
import { describe, it, expect } from 'vitest';
import { Suspense } from 'react';
import { render, waitFor } from '@testing-library/react';
import { eeLazy, isEeAvailable } from './eeModules';

describe('eeModules', () => {
  it('a module absent from this edition renders nothing, without throwing', async () => {
    const Missing = eeLazy('not-in-this-edition' as never, 'Anything');
    const { container } = render(<Suspense fallback={<p>loading</p>}><Missing /></Suspense>);
    await waitFor(() => expect(container.textContent).toBe('')); // the fallback goes away, nothing replaces it
    expect(isEeAvailable('not-in-this-edition' as never)).toBe(false);
  });
  it('an unknown export of a present module also renders nothing', { timeout: 10000 }, async () => {
    const Ghost = eeLazy('vpn', 'NoSuchScreen');
    const { container } = render(<Suspense fallback={<p>loading</p>}><Ghost /></Suspense>);
    await waitFor(() => expect(container.textContent).toBe(''), { timeout: 8000 }); // loads the real module once
  });
});
