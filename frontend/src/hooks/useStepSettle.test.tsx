// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useStepSettle } from './useStepSettle';

describe('useStepSettle', () => {
  it('false on mount; after a step change: settling (state) and isSettling() (sync) are true, then false after the window', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ step }) => useStepSettle(step, 500), { initialProps: { step: 1 } });
    expect(result.current.settling).toBe(false);
    expect(result.current.isSettling()).toBe(false);
    rerender({ step: 2 });
    expect(result.current.settling).toBe(true);
    expect(result.current.isSettling()).toBe(true);
    act(() => { vi.advanceTimersByTime(499); });
    expect(result.current.settling).toBe(true);
    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current.settling).toBe(false);
    expect(result.current.isSettling()).toBe(false);
    vi.useRealTimers();
  });
});
