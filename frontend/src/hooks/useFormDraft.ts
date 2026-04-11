import { useState, useEffect } from 'react';

interface UseFormDraftOptions {
  /**
   * Decide at mount time whether to restore a persisted draft. If this
   * returns false, any existing draft is discarded and the initial state
   * is returned. Defaults to "always resume".
   */
  resumeWhen?: () => boolean;
}

/**
 * Persists form state to sessionStorage under `key` on every change, and
 * rehydrates it on mount. Returns the usual [state, setState] tuple plus a
 * `clearDraft` helper to wipe the entry (use it on successful submit or
 * explicit discard).
 *
 * Example:
 *   const [form, setForm, clearDraft] = useFormDraft('backendNew.draft', {
 *     name: '', host: '', tags: ''
 *   });
 *   // ...
 *   mutation.mutate(form, { onSuccess: () => { clearDraft(); navigate(...); } });
 */
export function useFormDraft<T>(
  key: string,
  initial: T,
  options: UseFormDraftOptions = {}
): [T, React.Dispatch<React.SetStateAction<T>>, () => void] {
  const [state, setState] = useState<T>(() => {
    const shouldResume = options.resumeWhen ? options.resumeWhen() : true;
    if (!shouldResume) {
      sessionStorage.removeItem(key);
      return initial;
    }
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return initial;
      return JSON.parse(raw) as T;
    } catch {
      return initial;
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(state));
    } catch {
      // Quota exceeded or privacy mode — fail silently
    }
  }, [key, state]);

  const clearDraft = (): void => {
    sessionStorage.removeItem(key);
  };

  return [state, setState, clearDraft];
}
