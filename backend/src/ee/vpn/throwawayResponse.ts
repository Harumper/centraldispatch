// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** What the throwaway-enrollment route returns to the admin (shown once; Cache-Control: no-store). */
import type { ThrowawayMaterials } from './throwawayService.js';

export function throwawayResponse(m: ThrowawayMaterials) {
  return { sessionId: m.sessionId, pendingIp: m.pendingIp, expiresAt: m.expiresAt, materials: m };
}
