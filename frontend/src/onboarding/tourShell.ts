// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The tour "shell": one standardized look and button set for every step. Only types are
 * imported from driver.js here (erased at build), so this module never pulls the library
 * into the main bundle — the runtime is loaded by loadDriver().
 */
import type { Config, PopoverDOM } from 'driver.js';

export const TOUR_POPOVER_CLASS = 'cd-tour';

type T = (key: string) => string;

/** Driver.js options shared by every step (look, buttons, overlay). */
export function tourDriverConfig(t: T): Config {
  return {
    animate: true,
    allowClose: true,
    // A stray click on the dimmed page must not end the tour (Skip / Esc / × do).
    overlayClickBehavior: 'none',
    overlayColor: '#030712',
    overlayOpacity: 0.7,
    stagePadding: 6,
    stageRadius: 10,
    popoverClass: TOUR_POPOVER_CLASS,
    showProgress: false,
    showButtons: ['next', 'close'],
    nextBtnText: t('tour:next'),
    prevBtnText: t('tour:previous'),
    doneBtnText: t('tour:finish'),
  };
}

export interface ShellActions {
  skipLabel: string;
  onSkip: () => void;
  /** "Don't show again": ends the tour AND records it as done for this user. */
  dismiss?: { label: string; onDismiss: () => void };
  /** Present when the anchor is missing: a "Go there" button instead of a dead end. */
  go?: { label: string; onGo: () => void };
}

/** Adds the shell's own buttons (Skip, optional "Go there") to a rendered popover. Pure DOM, testable. */
export function decoratePopover(popover: Pick<PopoverDOM, 'footerButtons'>, actions: ShellActions): void {
  const make = (label: string, cls: string, onClick: () => void, testId: string) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.className = cls;
    b.dataset.testid = testId;
    b.addEventListener('click', onClick);
    return b;
  };
  if (actions.dismiss) popover.footerButtons.prepend(make(actions.dismiss.label, 'cd-tour-skip', actions.dismiss.onDismiss, 'tour-dismiss'));
  popover.footerButtons.prepend(make(actions.skipLabel, 'cd-tour-skip', actions.onSkip, 'tour-skip'));
  if (actions.go) popover.footerButtons.append(make(actions.go.label, 'cd-tour-go', actions.go.onGo, 'tour-go'));
}
