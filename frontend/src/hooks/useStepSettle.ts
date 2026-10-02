// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Wizard guard against "one click on Next submits the form".
 *
 * Mechanism (browser): Next and the final Create button sit at the same place. When both
 * are plain sibling <button>s React REUSES the DOM node and only flips its `type`. A click
 * on Next runs the React handler (step changes), the browser then runs a microtask
 * checkpoint — React re-renders, the very same node is now type="submit" — and only THEN
 * applies the button's activation behaviour, which reads the CURRENT type: the form is
 * submitted by the click that was meant to navigate. The fix is twofold: the owner gives
 * Next and Create distinct React keys (a fresh node, the original stays type="button"),
 * and this hook lets the submit handler refuse, synchronously, any submit that follows a
 * step change too closely. `settling` (state) also disables the button for the window.
 */
import { useEffect, useRef, useState } from 'react';

export const STEP_SETTLE_MS = 600;

export interface StepSettle {
  /** True for `ms` after a step change (render-time; drives `disabled`). */
  settling: boolean;
  /** Synchronous check for event handlers — refs do not wait for a re-render. */
  isSettling: () => boolean;
}

export function useStepSettle(step: number | string, ms: number = STEP_SETTLE_MS): StepSettle {
  const [settling, setSettling] = useState(false);
  const lastStep = useRef(step);
  const changedAt = useRef<number>(0);
  if (lastStep.current !== step) { lastStep.current = step; changedAt.current = Date.now(); }
  useEffect(() => {
    if (changedAt.current === 0) return;
    setSettling(true);
    const t = setTimeout(() => setSettling(false), ms);
    return () => clearTimeout(t);
  }, [step, ms]);
  const isSettling = () => changedAt.current !== 0 && Date.now() - changedAt.current < ms;
  return { settling, isSettling };
}
