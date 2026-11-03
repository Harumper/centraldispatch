// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Agent port — the live channels, by consumer id (one per standby host: a reconnecting one replaces its
 * previous socket). Used to push a mirror manifest, and to cut a removed standby host. Retrait de l'agent
 * (lot 3): no backend agent any more — the standby hosts of multi-host HA are its only users until lot 4.
 */
import type { WebSocket } from 'ws';

const live = new Map<string, WebSocket>();

export function attach(consumerId: string, ws: WebSocket): void {
  const previous = live.get(consumerId);
  if (previous && previous !== ws) previous.close(4000, 'replaced by a new connection');
  live.set(consumerId, ws);
  ws.on('close', () => { if (live.get(consumerId) === ws) live.delete(consumerId); });
}

export const isOnline = (consumerId: string): boolean => live.has(consumerId);

/** Send one frame to a connected host; false when it is offline. */
export function send(consumerId: string, frame: Record<string, unknown>): boolean {
  const ws = live.get(consumerId);
  if (!ws) return false;
  ws.send(JSON.stringify(frame));
  return true;
}

/** Removal / re-registration: the channel closes at once (its certificate no longer opens a new one). */
export function cut(consumerId: string, reason = 'revoked'): void {
  live.get(consumerId)?.close(4001, reason);
  live.delete(consumerId);
}
