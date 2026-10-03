// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi } from 'vitest';
import { tourDriverConfig, decoratePopover, TOUR_POPOVER_CLASS } from './tourShell';
import { waitForAnchor } from './waitForAnchor';

describe('tour shell', () => {
  it('one standardized config: app popover class, translated buttons, dark overlay, closable', () => {
    const c = tourDriverConfig((k) => `T:${k}`);
    expect(c).toMatchObject({ popoverClass: TOUR_POPOVER_CLASS, allowClose: true, nextBtnText: 'T:tour:next', prevBtnText: 'T:tour:previous', doneBtnText: 'T:tour:finish', showButtons: ['next', 'close'] });
    expect(TOUR_POPOVER_CLASS).toBe('cd-tour');
  });
  it('decoratePopover adds Skip first, and "Go there" only when the anchor is missing', () => {
    const footer = document.createElement('div');
    footer.append(document.createElement('button'));
    const onSkip = vi.fn(), onGo = vi.fn();
    decoratePopover({ footerButtons: footer }, { skipLabel: 'Skip', onSkip, go: { label: 'Go', onGo } });
    const buttons = Array.from(footer.querySelectorAll('button'));
    expect(buttons[0].textContent).toBe('Skip');
    expect(buttons[buttons.length - 1].textContent).toBe('Go');
    buttons[0].click(); buttons[buttons.length - 1].click();
    expect(onSkip).toHaveBeenCalledTimes(1); expect(onGo).toHaveBeenCalledTimes(1);
    const footer2 = document.createElement('div');
    decoratePopover({ footerButtons: footer2 }, { skipLabel: 'Skip', onSkip });
    expect(footer2.querySelector('[data-testid="tour-go"]')).toBeNull();
  });
});

describe('waitForAnchor', () => {
  it('resolves at once when present, when it appears later, and null after the timeout', async () => {
    document.body.innerHTML = '<div data-tour="here"></div>';
    expect(await waitForAnchor('here', 100)).not.toBeNull();
    const later = waitForAnchor('later', 1000);
    setTimeout(() => { const d = document.createElement('div'); d.dataset.tour = 'later'; document.body.append(d); }, 20);
    expect(await later).not.toBeNull();
    expect(await waitForAnchor('never', 50)).toBeNull();
  });
});
