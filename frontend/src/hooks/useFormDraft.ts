import { useState, useEffect } from 'react';

interface UseFormDraftOptions {
  /**
   * Decide at mount time whether to restore a persisted draft. If this
   * returns false, any existing draft is discarded and the initial state
   * is returned. Defaults to "always resume".
   */
  resumeWhen?: () => boolean;
  /**
   * Field names that must NEVER be persisted to sessionStorage (passwords,
   * API secrets, tokens…).  These fields are stripped before writing and
   * reset to their initial value on rehydration.
   */
  sensitiveFields?: string[];
}

/**
 * Persists form state to sessionStorage under `key` on every change, and
 * rehydrates it on mount. Pass `null` as key for plain, non-persisted state
 * (edit-in-place forms) with the same API. Returns the usual [state, setState] tuple plus a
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
function stripSensitive(
  current: Record<string, unknown>,
  initial: Record<string, unknown>,
  fields: string[],
): Record<string, unknown> {
  const clean = { ...current };
  for (const f of fields) clean[f] = initial[f] ?? '';
  return clean;
}

export function useFormDraft<T>(
  key: string | null,
  initial: T,
  options: UseFormDraftOptions = {}
): [T, React.Dispatch<React.SetStateAction<T>>, () => void] {
  const [state, setState] = useState<T>(() => {
    if (key === null) return initial; // no persistence requested (e.g. edit-in-place forms)
    const shouldResume = options.resumeWhen ? options.resumeWhen() : true;
    if (!shouldResume) {
      sessionStorage.removeItem(key);
      return initial;
    }
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return initial;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return initial;
      // Keep only the fields the CURRENT form knows. A draft saved by an older
      // version of the form (e.g. with a since-removed field) must not smuggle
      // that field into the payload — it once sent `dockerNetwork: ''` to a
      // strict schema and broke instance creation with a 400.
      const known: Record<string, unknown> = { ...(initial as Record<string, unknown>) };
      for (const k of Object.keys(known)) if (k in parsed) known[k] = parsed[k];
      return known as T;
    } catch {
      return initial;
    }
  });

  useEffect(() => {
    if (key === null) return;
    try {
      const toStore = options.sensitiveFields?.length
        ? stripSensitive(state as Record<string, unknown>, initial as Record<string, unknown>, options.sensitiveFields)
        : state;
      sessionStorage.setItem(key, JSON.stringify(toStore));
    } catch {
      // Quota exceeded or privacy mode — fail silently
    }
  }, [key, state]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearDraft = (): void => {
    if (key !== null) sessionStorage.removeItem(key);
  };

  return [state, setState, clearDraft];
}
