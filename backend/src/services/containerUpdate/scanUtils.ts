// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Pure helpers of the scheduled update scan, extracted from scheduledCheck (Q2):
 * the maintenance-window clock test and the bounded-concurrency mapper. No contact
 * with the scan/dedup/notify path itself.
 */
import type { UpdateConfig } from './scheduledCheck.js';

/**
 * Check if we're within the maintenance window.
 */
export function isInMaintenanceWindow(config: UpdateConfig): boolean {
  if (!config.maintenanceWindowEnabled) {
    return true;
  }

  const now = new Date();
  const currentHour = now.getHours();

  const start = config.maintenanceWindowStart!;
  const end = config.maintenanceWindowEnd!;

  // Handle overnight window (e.g., 22:00 - 05:00)
  if (start > end) {
    return currentHour >= start || currentHour < end;
  }

  // Normal window (e.g., 02:00 - 05:00)
  return currentHour >= start && currentHour < end;
}

/**
 * Run `fn` over `items` with bounded concurrency, preserving INPUT ORDER in the
 * returned array. `fn` handles its own errors; a thrown value is mapped via
 * `onThrow` so one item never rejects the whole batch (allSettled semantics).
 */
export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
  onThrow: (item: T, error: unknown) => R
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = await fn(items[i]);
      } catch (error) {
        out[i] = onThrow(items[i], error);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
