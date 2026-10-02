// SPDX-License-Identifier: AGPL-3.0-or-later
/** Canvas A1 window frame: positioned from the windows state, grip drag moves it (pointer capture), pointerdown brings it to front, content and X belong to the panel; without context it renders statically. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CanvasWindow from './CanvasWindow';
import { CanvasWindowsContext, type CanvasWindowsApi } from './useCanvasWindows';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const api = (): CanvasWindowsApi => ({
  windows: [{ id: 'w1', selection: { kind: 'container', sel: { instanceId: 'i', target: 'traefik', title: 'i' } }, source: { kind: 'node', nodeId: 'traefik-i' }, x: 100, y: 40, z: 2 }],
  open: vi.fn(), close: vi.fn(), closeLast: vi.fn(), focus: vi.fn(), move: vi.fn(), prune: vi.fn(),
  containerRef: { current: { getBoundingClientRect: () => ({ left: 10, top: 20 }) } as unknown as HTMLDivElement },
});

describe('CanvasWindow', () => {
  it('positions from the state, drags by the grip (delta applied to the window origin), focuses on pointerdown', () => {
    const a = api();
    render(<CanvasWindowsContext.Provider value={a}><CanvasWindow windowId="w1" label="win" testId="win" header={<h3>title + X</h3>}><p>content</p></CanvasWindow></CanvasWindowsContext.Provider>);
    const win = screen.getByTestId('win');
    expect(win).toHaveStyle({ position: 'absolute', left: '100px', top: '40px', width: '320px', zIndex: '32' });
    expect(win).toHaveTextContent('content');
    // Fixed header: title and X live outside the scrollable body, so they never scroll away.
    const body = screen.getByTestId('window-body');
    expect(body.className).toMatch(/overflow-y-auto/);
    expect(body).not.toContainElement(screen.getByText('title + X'));
    expect(screen.getByTestId('window-header')).toContainElement(screen.getByText('title + X'));
    expect(body).toContainElement(screen.getByText('content'));
    fireEvent.pointerDown(win);
    expect(a.focus).toHaveBeenCalledWith('w1');
    const grip = screen.getByTestId('window-handle');
    // Pointer at client (150, 80) = container-relative (140, 60): the window origin (100, 40) stays under the finger offset (40, 20).
    fireEvent.pointerDown(grip, { clientX: 150, clientY: 80, pointerId: 1 });
    fireEvent.pointerMove(grip, { clientX: 250, clientY: 130, pointerId: 1 });
    expect(a.move).toHaveBeenCalledWith('w1', 200, 90);
    fireEvent.pointerUp(grip, { pointerId: 1 });
    fireEvent.pointerMove(grip, { clientX: 400, clientY: 400, pointerId: 1 });
    expect(a.move).toHaveBeenCalledTimes(1); // released: no more moves
  });
  it('without a windows context: static at the origin, no crash (panel unit tests)', () => {
    render(<CanvasWindow windowId="x" label="win" testId="win" header={<span>h</span>}><p>c</p></CanvasWindow>);
    const win = screen.getByTestId('win');
    expect(win).toHaveStyle({ left: '0px', top: '0px' });
    fireEvent.pointerDown(screen.getByTestId('window-handle'), { clientX: 1, clientY: 1, pointerId: 1 });
    fireEvent.pointerMove(screen.getByTestId('window-handle'), { clientX: 50, clientY: 50, pointerId: 1 });
    expect(win).toHaveStyle({ left: '0px' });
  });
});
