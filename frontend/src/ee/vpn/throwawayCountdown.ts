// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** Pure helpers of the throwaway-enrollment state (tested without rendering). */
import type { ThrowawaySession, ThrowawayStatus, ThrowawayView } from './vpnApi';

/** "mm:ss" left before `expiresAt` (00:00 once past). */
export function countdown(expiresAt: string, now: number): string {
  const s = Math.max(0, Math.floor((new Date(expiresAt).getTime() - now) / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * The state to show: the server's view when it is about THIS session (a relaunch replaces it),
 * else the local one; a pending session past its end is expired.
 */
export function sessionStatus(session: Pick<ThrowawaySession, 'sessionId' | 'expiresAt'> | null, live: ThrowawayView | null | undefined, now: number): ThrowawayStatus | null {
  const ref = session ?? live;
  if (!ref) return null;
  const server = live && (!session || live.sessionId === session.sessionId) ? live.status : 'PENDING';
  return server === 'PENDING' && new Date(ref.expiresAt).getTime() <= now ? 'EXPIRED' : server;
}
