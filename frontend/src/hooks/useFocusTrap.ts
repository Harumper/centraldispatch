// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Traps Tab focus inside the returned ref while `active` is true.
 *
 * - Focuses the first focusable element on activation.
 * - Tab from the last element wraps to the first; Shift+Tab from the
 *   first wraps to the last.
 * - Listens for Escape and calls `onEscape` if provided.
 *
 * Use it on modal containers so keyboard users can not Tab out of an
 * open dialog into the page behind.
 */
export function useFocusTrap<T extends HTMLElement>(
  active: boolean,
  onEscape?: () => void
): React.RefObject<T | null> {
  const containerRef = useRef<T>(null);

  useEffect(() => {
    if (!active || !containerRef.current) return;

    const container = containerRef.current;
    // Save the element that had focus before the trap so we can restore it on close.
    const previouslyFocused = document.activeElement as HTMLElement | null;

    const focusables = (): HTMLElement[] =>
      Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));

    // Focus the first focusable on activation.
    const initial = focusables()[0];
    initial?.focus();

    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && onEscape) {
        e.stopPropagation();
        onEscape();
        return;
      }
      if (e.key !== 'Tab') return;

      const items = focusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];

      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    container.addEventListener('keydown', handleKeyDown);
    return () => {
      container.removeEventListener('keydown', handleKeyDown);
      // Restore focus to whatever opened the trap.
      previouslyFocused?.focus?.();
    };
  }, [active, onEscape]);

  return containerRef;
}
