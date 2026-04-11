import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useFormDraft } from './useFormDraft';

const KEY = 'test.draft';

interface Form {
  name: string;
  count: number;
}

describe('useFormDraft', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('returns the initial value on first mount', () => {
    const { result } = renderHook(() => useFormDraft<Form>(KEY, { name: '', count: 0 }));
    const [state] = result.current;
    expect(state).toEqual({ name: '', count: 0 });
  });

  it('persists state changes to sessionStorage', () => {
    const { result } = renderHook(() => useFormDraft<Form>(KEY, { name: '', count: 0 }));
    act(() => {
      const [, setState] = result.current;
      setState({ name: 'hello', count: 3 });
    });
    expect(JSON.parse(sessionStorage.getItem(KEY)!)).toEqual({ name: 'hello', count: 3 });
  });

  it('rehydrates persisted state on remount', () => {
    sessionStorage.setItem(KEY, JSON.stringify({ name: 'restored', count: 7 }));
    const { result } = renderHook(() => useFormDraft<Form>(KEY, { name: '', count: 0 }));
    const [state] = result.current;
    expect(state).toEqual({ name: 'restored', count: 7 });
  });

  it('clearDraft removes the entry from sessionStorage', () => {
    sessionStorage.setItem(KEY, JSON.stringify({ name: 'foo', count: 1 }));
    const { result } = renderHook(() => useFormDraft<Form>(KEY, { name: '', count: 0 }));
    act(() => {
      const [, , clearDraft] = result.current;
      clearDraft();
    });
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it('discards the persisted draft when resumeWhen returns false', () => {
    sessionStorage.setItem(KEY, JSON.stringify({ name: 'stale', count: 99 }));
    const { result } = renderHook(() =>
      useFormDraft<Form>(KEY, { name: '', count: 0 }, { resumeWhen: () => false })
    );
    const [state] = result.current;
    // The stale draft is dropped — the hook returns the initial value.
    // (sessionStorage will be re-populated with that initial value by the
    // useEffect, so we assert on the *content* not the absence of the key.)
    expect(state).toEqual({ name: '', count: 0 });
    expect(JSON.parse(sessionStorage.getItem(KEY)!)).toEqual({ name: '', count: 0 });
  });

  it('survives invalid JSON without throwing', () => {
    sessionStorage.setItem(KEY, '{not json');
    const { result } = renderHook(() => useFormDraft<Form>(KEY, { name: '', count: 0 }));
    const [state] = result.current;
    expect(state).toEqual({ name: '', count: 0 });
  });
});
