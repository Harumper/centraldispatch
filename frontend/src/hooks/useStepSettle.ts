/**
 * Wizard guard: after a step change, the final "Create" button takes the exact place
 * the "Next" button had. A double click (or a second click on a slow re-render) then
 * submits the form and creates the entity before the last step is even seen. While
 * `settling` is true (a short window after every step change) the submit is refused
 * and its button disabled.
 */
import { useEffect, useRef, useState } from 'react';

export const STEP_SETTLE_MS = 600;

export function useStepSettle(step: number | string, ms: number = STEP_SETTLE_MS): boolean {
  const [settling, setSettling] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setSettling(true);
    const t = setTimeout(() => setSettling(false), ms);
    return () => clearTimeout(t);
  }, [step, ms]);
  return settling;
}
