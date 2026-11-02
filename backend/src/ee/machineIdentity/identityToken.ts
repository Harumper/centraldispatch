// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Machine identities — a random secret (32 bytes, base64url) and its stored SHA-256 (a high-entropy random secret
 * needs no slow hash). Lot R1: moved out of the cert broker (consumerToken.ts), used by the agents' enrollment and
 * the standby hosts.
 */
import { randomBytes, createHash } from 'node:crypto';

export const newSecret = (): string => randomBytes(32).toString('base64url');
export const hashSecret = (secret: string): string => createHash('sha256').update(secret, 'utf8').digest('hex');
