// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** What the throwaway-enrollment route returns to the admin (shown once; Cache-Control: no-store). */
import type { ThrowawayMaterials } from './throwawayService.js';
import { buildThrowawayScript, buildThrowawayCommand, fileName } from './enrollScript.js';

export function throwawayResponse(m: ThrowawayMaterials) {
  const script = buildThrowawayScript(m);
  return { sessionId: m.sessionId, pendingIp: m.pendingIp, expiresAt: m.expiresAt, command: buildThrowawayCommand(script), script, fileName: fileName(m.nodeName) };
}
