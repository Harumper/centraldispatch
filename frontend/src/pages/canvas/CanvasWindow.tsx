// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas A1 — a free, draggable detail window (replaces the anchored popover). Absolute position
 * inside the canvas container, a grip bar on top to drag it (pointer capture), click anywhere to
 * bring it to front. The panel provides a FIXED header (title + X, never scrolled away) and a
 * scrollable body. Without a windows context (unit tests of the panels) it renders statically.
 */
import { useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useCanvasWindowsApi, WINDOW_W } from './useCanvasWindows';

interface Props { windowId: string; label: string; testId?: string; header: ReactNode; children: ReactNode }

export default function CanvasWindow({ windowId, label, testId, header, children }: Props) {
  const { t } = useTranslation(['canvas']);
  const api = useCanvasWindowsApi();
  const frame = api?.windows.find(w => w.id === windowId) ?? { x: 0, y: 0, z: 0 };
  const drag = useRef<{ dx: number; dy: number } | null>(null);

  const onHandleDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!api) return;
    const container = api.containerRef.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
    drag.current = { dx: e.clientX - container.left - frame.x, dy: e.clientY - container.top - frame.y };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  };
  const onHandleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!api || !drag.current) return;
    const container = api.containerRef.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
    api.move(windowId, e.clientX - container.left - drag.current.dx, e.clientY - container.top - drag.current.dy);
  };
  const onHandleUp = (e: React.PointerEvent<HTMLDivElement>) => {
    drag.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };

  return (
    <div role="dialog" aria-label={label} data-testid={testId} data-window-id={windowId}
      onPointerDown={() => api?.focus(windowId)}
      style={{ position: 'absolute', left: frame.x, top: frame.y, width: WINDOW_W, zIndex: 30 + frame.z }}
      className="rounded-xl bg-surface-secondary/95 backdrop-blur border border-border shadow-2xl text-sm text-content-primary">
      <div role="presentation" data-testid="window-handle" title={t('canvas:window.drag')}
        onPointerDown={onHandleDown} onPointerMove={onHandleMove} onPointerUp={onHandleUp} onPointerCancel={onHandleUp}
        className="h-3 cursor-grab active:cursor-grabbing rounded-t-xl bg-surface-tertiary/60 flex items-center justify-center touch-none select-none">
        <span aria-hidden="true" className="block h-1 w-10 rounded-full bg-content-muted/60" />
      </div>
      <div data-testid="window-header" className="shrink-0">{header}</div>
      <div data-testid="window-body" className="max-h-[60vh] overflow-y-auto rounded-b-xl">{children}</div>
    </div>
  );
}
