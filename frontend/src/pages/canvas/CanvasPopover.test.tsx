/** Canvas popover: anchored by Floating UI (offset+flip+shift+arrow), follows its element (autoUpdate, no close on pan), dismissed by Escape or a SHORT outside click — not by a drag, not by an inside click. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import CanvasPopover, { POPOVER_MIDDLEWARE, SHORT_CLICK_PX } from './CanvasPopover';

const anchorEl = () => { const el = document.createElement('div'); el.getBoundingClientRect = () => ({ x: 600, y: 300, width: 200, height: 80, top: 300, left: 600, right: 800, bottom: 380, toJSON: () => ({}) }); document.body.appendChild(el); return el; };
const press = (x: number, y: number, target: Element = document.body) => { fireEvent.pointerDown(target, { clientX: x, clientY: y }); };
const release = (x: number, y: number, target: Element = document.body) => { fireEvent.pointerUp(target, { clientX: x, clientY: y }); };

describe('CanvasPopover', () => {
  it('middleware: offset, flip, shift (+ arrow when an arrow element is given)', () => {
    expect(POPOVER_MIDDLEWARE().map(m => m.name)).toEqual(['offset', 'flip', 'shift']);
    expect(POPOVER_MIDDLEWARE(createRef<SVGSVGElement>()).map(m => m.name)).toEqual(['offset', 'flip', 'shift', 'arrow']);
    expect(SHORT_CLICK_PX).toBe(5);
  });
  it('renders a positioned dialog with an arrow and the content, in a portal', async () => {
    render(<div data-testid="canvas"><CanvasPopover anchor={anchorEl()} onClose={vi.fn()} label="Container stats" testId="pop"><p>hello</p></CanvasPopover></div>);
    const pop = await screen.findByTestId('pop');
    expect(pop).toHaveAttribute('role', 'dialog');
    expect(pop).toHaveTextContent('hello');
    expect(pop.style.position).toBe('absolute');
    await waitFor(() => expect(pop.style.transform || pop.style.left).toBeTruthy());
    expect(pop.querySelector('[data-testid="popover-arrow"]')).not.toBeNull();
    expect(screen.getByTestId('canvas')).not.toContainElement(pop);
    // Portaled to <body>, outside the app layout: the popover must set its own text colour.
    expect(pop.className).toMatch(/text-content-primary/);
  });
  it('Escape closes; a short outside click closes; a drag (pointer moved ≥ 5 px) and an inside click do not', async () => {
    const onClose = vi.fn();
    render(<CanvasPopover anchor={anchorEl()} onClose={onClose} label="x" testId="pop"><button>inside</button></CanvasPopover>);
    await screen.findByTestId('pop');
    const inside = screen.getByText('inside');
    press(10, 10, inside); release(10, 10, inside);
    expect(onClose).not.toHaveBeenCalled();
    press(100, 100); release(140, 100);           // pan/drag on the canvas
    expect(onClose).not.toHaveBeenCalled();
    press(100, 100); release(102, 101);           // short click elsewhere (jitter < 5 px)
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
