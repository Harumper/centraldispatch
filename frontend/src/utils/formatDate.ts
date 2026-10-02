// SPDX-License-Identifier: AGPL-3.0-or-later
import i18n from '../i18n';

/**
 * Convert the current i18n language to a BCP 47 locale tag accepted by Intl.
 * Add new entries here as new languages are supported.
 */
function currentLocale(): string {
  switch (i18n.language) {
    case 'fr':
    case 'fr-FR':
      return 'fr-FR';
    case 'en':
    case 'en-US':
    default:
      return 'en-US';
  }
}

const DASH = '—';

/**
 * Format an ISO date (or Date) as a localized date string.
 * Returns a dash for null/undefined/invalid values so callers don't need to
 * sprinkle ternaries everywhere.
 */
export function formatDate(iso: string | Date | null | undefined): string {
  if (!iso) return DASH;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return DASH;
  return d.toLocaleDateString(currentLocale());
}

/**
 * Format an ISO date (or Date) as a localized time-of-day string (HH:MM:SS).
 */
export function formatTime(iso: string | Date | null | undefined): string {
  if (!iso) return DASH;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return DASH;
  return d.toLocaleTimeString(currentLocale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

/**
 * Format an ISO date (or Date) as a localized date + time string.
 */
export function formatDateTime(iso: string | Date | null | undefined): string {
  if (!iso) return DASH;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return DASH;
  return d.toLocaleString(currentLocale());
}
