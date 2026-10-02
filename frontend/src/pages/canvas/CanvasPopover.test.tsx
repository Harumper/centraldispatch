/** Canvas popover: anchored by Floating UI (offset+flip+shift so it never clips), dismissed by Escape and outside press, not by inside clicks. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CanvasPopover, { POPOVER_MIDDLEWARE } from './CanvasPopover';

const anchorEl = () => { const el = document.createElement('div'); el.getBoundingClientRect = () => ({ x: 600, y: 300, width: 200, height: 80, top: 300, left: 600, right: 800, bottom: 380, toJSON: () => ({}) }); document.body.appendChild(el); return el; };

describe('CanvasPopover', () => {
  it('uses offset, flip and shift so the popover stays on screen whatever the anchor position', () => {
    expect(POPOVER_MIDDLEWARE().map(m => m.name)).toEqual(['offset', 'flip', 'shift']);
  });
  it('renders a positioned dialog (Floating UI styles) with the content, in a portal', async () => {
    render(<div data-testid="canvas"><CanvasPopover anchor={anchorEl()} onClose={vi.fn()} label="Container stats" testId="pop"><p>hello</p></CanvasPopover></div>);
    const pop = await screen.findByTestId('pop');
    expect(pop).toHaveAttribute('role', 'dialog');
    expect(pop).toHaveTextContent('hello');
    expect(pop.style.position).toBe('absolute');
    await waitFor(() => expect(pop.style.transform || pop.style.left).toBeTruthy());
    expect(screen.getByTestId('canvas')).not.toContainElement(pop); // portal: not clipped by the canvas wrapper
    expect(pop.className).toMatch(/max-h-\[70vh\]/);
  });
  it('Escape and an outside press close it; a click inside does not', async () => {
    const onClose = vi.fn();
    render(<CanvasPopover anchor={anchorEl()} onClose={onClose} label="x" testId="pop"><button>inside</button></CanvasPopover>);
    await screen.findByTestId('pop');
    await userEvent.click(screen.getByText('inside'));
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(document.body);
    fireEvent.mouseDown(document.body);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
  });
});
