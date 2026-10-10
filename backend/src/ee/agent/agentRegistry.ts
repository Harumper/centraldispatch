// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Backend cert agent (lot 6) — the live channels, by consumer id (one per agent: a reconnecting agent
 * replaces its previous socket). Used to push a new desired config, and to cut a revoked agent.
 */
import type { WebSocket } from 'ws';
import { desiredConfig } from './deploymentService.js';

const live = new Map<string, WebSocket>();

export function attach(consumerId: string, ws: WebSocket): void {
  const previous = live.get(consumerId);
  if (previous && previous !== ws) previous.close(4000, 'replaced by a new connection');
  live.set(consumerId, ws);
  ws.on('close', () => { if (live.get(consumerId) === ws) live.delete(consumerId); });
}

export const isOnline = (consumerId: string): boolean => live.has(consumerId);

/** Send the current desired config to the agent, if connected. */
export async function pushConfig(consumerId: string): Promise<boolean> {
  const ws = live.get(consumerId);
  if (!ws) return false;
  ws.send(JSON.stringify(await desiredConfig(consumerId)));
  return true;
}

/** Revocation: the channel closes at once (its certificate no longer opens a new one). */
export function cut(consumerId: string, reason = 'revoked'): void {
  live.get(consumerId)?.close(4001, reason);
  live.delete(consumerId);
}
