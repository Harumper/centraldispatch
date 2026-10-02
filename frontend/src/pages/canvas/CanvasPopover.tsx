/**
 * Canvas — popover anchored to the clicked node/edge (replaces the fixed side panel).
 * Floating UI: offset + flip + shift keep it fully on screen whatever the anchor's position
 * (node at the right/bottom edge → it flips to the other side). Dismissed by an outside
 * press or Escape (useDismiss); the canvas owner also closes it on pan/zoom (onMoveStart)
 * instead of following the anchor. Compact: fixed width, max height with inner scroll.
 */
import { useLayoutEffect, type ReactNode } from 'react';
import { useFloating, autoUpdate, offset, flip, shift, useDismiss, useInteractions, FloatingPortal, type ReferenceType } from '@floating-ui/react';

export const POPOVER_MIDDLEWARE = () => [offset(12), flip({ padding: 8 }), shift({ padding: 8 })];

interface Props { anchor: ReferenceType | null; onClose: () => void; label: string; testId?: string; children: ReactNode }

export default function CanvasPopover({ anchor, onClose, label, testId, children }: Props) {
  const { refs, floatingStyles, context } = useFloating({
    open: true,
    onOpenChange: (open) => { if (!open) onClose(); },
    placement: 'right-start',
    middleware: POPOVER_MIDDLEWARE(),
    whileElementsMounted: autoUpdate,
  });
  // Position reference (not the DOM reference): accepts a real node wrapper or a virtual click point.
  useLayoutEffect(() => { refs.setPositionReference(anchor); }, [anchor, refs]);
  const dismiss = useDismiss(context, { outsidePress: true, escapeKey: true });
  const { getFloatingProps } = useInteractions([dismiss]);
  return (
    <FloatingPortal>
      <div ref={refs.setFloating} style={floatingStyles} {...getFloatingProps()} role="dialog" aria-label={label} data-testid={testId}
        className="z-30 w-80 max-h-[70vh] overflow-y-auto rounded-xl bg-surface-secondary/95 backdrop-blur border border-border shadow-2xl text-sm">
        {children}
      </div>
    </FloatingPortal>
  );
}
