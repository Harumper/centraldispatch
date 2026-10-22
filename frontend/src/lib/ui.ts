// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Shared Tailwind class strings (Q4). EXACT strings previously duplicated across pages —
 * using one of these must render byte-identically to the inline class it replaced.
 * Close variants (other paddings, ring colors…) stay inline on purpose: merging them
 * would change rendering.
 */

/** Standard form input (2.5 padding, focus ring) — the settings/forms look. */
export const INPUT_CLASS =
  'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';

/** Compact input (2 padding, focus border) — the modals/tables look. */
export const INPUT_CLASS_COMPACT =
  'w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500';

/** Compact input without focus styling (read-mostly fields). */
export const INPUT_CLASS_BARE =
  'w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary';

/** Settings socle — the form input of every settings page (one look; replaces the per-page copies). */
export const INPUT_CLASS_FORM =
  'w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-sm text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';

/** Primary action button. */
export const BTN_PRIMARY =
  'px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white disabled:opacity-50';

/** Secondary (neutral) action button. */
export const BTN_SECONDARY =
  'px-4 py-2 bg-surface-tertiary hover:bg-surface-tertiary/70 rounded-lg text-content-primary disabled:opacity-50';
