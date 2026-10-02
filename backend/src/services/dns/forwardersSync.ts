// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Keeps Technitium's upstream forwarders aligned with the AppSettings row.
 *
 * Subscribes to AppSettings changes — whenever `dnsForwarders` differs from
 * what was last pushed, sends the new list to the Technitium API. Idempotent:
 * the same list is pushed at most once.
 */
import { onSettingsChange, getSettings } from '../appSettingsService.js';
import dnsService from '../dnsService.js';

let lastPushed: string | null = null;

async function pushForwarders(forwarders: string[]): Promise<void> {
  const key = forwarders.slice().sort().join(',');
  if (key === lastPushed) return;
  if (forwarders.length === 0) return;
  try {
    await dnsService.setForwarders(forwarders);
    lastPushed = key;
    console.log(`[DNS Forwarders] Pushed to Technitium: ${forwarders.join(', ')}`);
  } catch (err) {
    console.error('[DNS Forwarders] Failed to push:', (err as Error).message);
  }
}

export async function initForwardersSync(): Promise<void> {
  // Initial push on boot.
  try {
    const settings = await getSettings();
    await pushForwarders(settings.dnsForwarders || []);
  } catch (err) {
    console.error('[DNS Forwarders] Boot sync failed:', (err as Error).message);
  }

  // Subscribe to runtime changes.
  onSettingsChange(s => { void pushForwarders(s.dnsForwarders || []); });
}
