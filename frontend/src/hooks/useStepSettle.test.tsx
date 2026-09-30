import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useStepSettle } from './useStepSettle';

describe('useStepSettle', () => {
  it('false on mount, true right after a step change, false again after the window', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ step }) => useStepSettle(step, 500), { initialProps: { step: 1 } });
    expect(result.current).toBe(false);
    rerender({ step: 2 });
    expect(result.current).toBe(true);
    act(() => { vi.advanceTimersByTime(499); });
    expect(result.current).toBe(true);
    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current).toBe(false);
    vi.useRealTimers();
  });
});
