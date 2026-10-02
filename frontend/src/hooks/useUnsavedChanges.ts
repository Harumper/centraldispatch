// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef } from 'react';

/**
 * Warns the user before navigating away (browser refresh, tab close, URL
 * change) when there are unsaved changes. Returns a `confirmLeave` helper
 * the caller can use before triggering a manual `navigate()`.
 */
export function useUnsavedChanges(isDirty: boolean) {
  const dirtyRef = useRef(isDirty);
  dirtyRef.current = isDirty;

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      e.preventDefault();
      // Most browsers show a generic localized prompt; returnValue is required for legacy compat.
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);

  const confirmLeave = (): boolean => {
    if (!dirtyRef.current) return true;
    return window.confirm('You have unsaved changes. Discard them and leave this page?');
  };

  return { confirmLeave };
}
