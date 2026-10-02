// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useUnsavedChanges } from './useUnsavedChanges';

describe('useUnsavedChanges', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('confirmLeave returns true when not dirty without prompting', () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { result } = renderHook(() => useUnsavedChanges(false));
    expect(result.current.confirmLeave()).toBe(true);
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('confirmLeave prompts when dirty and returns the user choice', () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { result } = renderHook(() => useUnsavedChanges(true));
    expect(result.current.confirmLeave()).toBe(true);
    expect(confirmSpy).toHaveBeenCalledOnce();
  });

  it('confirmLeave returns false when the user dismisses the prompt', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { result } = renderHook(() => useUnsavedChanges(true));
    expect(result.current.confirmLeave()).toBe(false);
  });

  it('attaches a beforeunload handler that prevents default when dirty', () => {
    renderHook(() => useUnsavedChanges(true));
    const event = new Event('beforeunload') as BeforeUnloadEvent;
    const preventDefault = vi.spyOn(event, 'preventDefault');
    window.dispatchEvent(event);
    expect(preventDefault).toHaveBeenCalled();
  });

  it('does not block the unload when not dirty', () => {
    renderHook(() => useUnsavedChanges(false));
    const event = new Event('beforeunload') as BeforeUnloadEvent;
    const preventDefault = vi.spyOn(event, 'preventDefault');
    window.dispatchEvent(event);
    expect(preventDefault).not.toHaveBeenCalled();
  });
});
