/**
 * Format a date string to a localized date/time display.
 * Returns 'N/A' if the date is null/undefined.
 */
export function formatDate(date: string | null | undefined): string {
  if (!date) return 'N/A';
  return new Date(date).toLocaleString();
}
