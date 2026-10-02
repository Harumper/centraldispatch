/**
 * Canvas — popover anchored to the clicked node/edge. Floating UI: offset + flip + shift keep
 * it fully on screen, `arrow` points at the anchored element (repositioned with flip/shift),
 * `autoUpdate` makes it FOLLOW the element on pan, zoom and resize. Dismissal: Escape, or a
 * SHORT click outside (pointer travelled < SHORT_CLICK_PX between down and up) — a pan/drag
 * never closes it. Compact: fixed width, max height with inner scroll.
 */
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useFloating, autoUpdate, offset, flip, shift, arrow, useDismiss, useInteractions, FloatingPortal, FloatingArrow, type ReferenceType } from '@floating-ui/react';

export const SHORT_CLICK_PX = 5;
export const POPOVER_MIDDLEWARE = (arrowEl?: React.RefObject<SVGSVGElement | null>) =>
  [offset(12), flip({ padding: 8 }), shift({ padding: 8 }), ...(arrowEl ? [arrow({ element: arrowEl })] : [])];

interface Props { anchor: ReferenceType | null; onClose: () => void; label: string; testId?: string; children: ReactNode }

export default function CanvasPopover({ anchor, onClose, label, testId, children }: Props) {
  const arrowRef = useRef<SVGSVGElement | null>(null);
  const { refs, floatingStyles, context } = useFloating({
    open: true,
    onOpenChange: (open) => { if (!open) onClose(); },
    placement: 'right-start',
    middleware: POPOVER_MIDDLEWARE(arrowRef),
    whileElementsMounted: autoUpdate,
  });
  // Position reference (not the DOM reference): accepts a real node wrapper or a virtual click point.
  useLayoutEffect(() => { refs.setPositionReference(anchor); }, [anchor, refs]);
  const dismiss = useDismiss(context, { outsidePress: false, escapeKey: true });
  const { getFloatingProps } = useInteractions([dismiss]);

  // Short click outside = dismiss; a drag/pan (pointer moved) is not a click.
  useEffect(() => {
    let start: { x: number; y: number; inside: boolean } | null = null;
    const down = (e: PointerEvent) => { start = { x: e.clientX, y: e.clientY, inside: !!refs.floating.current?.contains(e.target as Node) }; };
    const up = (e: PointerEvent) => {
      if (!start) return;
      const { x, y, inside } = start; start = null;
      if (!inside && Math.hypot(e.clientX - x, e.clientY - y) < SHORT_CLICK_PX) onClose();
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointerup', up, true);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('pointerup', up, true); };
  }, [onClose, refs.floating]);

  return (
    <FloatingPortal>
      <div ref={refs.setFloating} style={floatingStyles} {...getFloatingProps()} role="dialog" aria-label={label} data-testid={testId}
        className="z-30 w-80 rounded-xl bg-surface-secondary/95 backdrop-blur border border-border shadow-2xl text-sm text-content-primary">
        <FloatingArrow ref={arrowRef} context={context} width={14} height={7} strokeWidth={1} fill="var(--bg-secondary)" stroke="var(--border-primary)" data-testid="popover-arrow" />
        <div className="max-h-[70vh] overflow-y-auto rounded-xl">{children}</div>
      </div>
    </FloatingPortal>
  );
}
