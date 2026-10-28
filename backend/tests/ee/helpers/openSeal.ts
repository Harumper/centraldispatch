// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Test helper (lot E1) — opens an agent seal the way the agent does (ee/agent/internal/agent/seal.go mirrors it):
 * ECDH(recipient private key, ephemeral public key) → HKDF-SHA256(no salt, SEAL_INFO, 32) → AES-256-GCM with the AAD.
 * Throws when the key, the AAD or the ciphertext is not the one sealed.
 */
import { createDecipheriv, createPrivateKey, createPublicKey, diffieHellman, hkdfSync } from 'node:crypto';
import { SEAL_INFO, sealAad, type Sealed, type SealContext } from '../../../src/ee/agent/agentSeal.js';

export function openSeal(recipientKeyPem: string, sealed: Sealed, ctx: Omit<SealContext, 'ts'>): string {
  const secret = diffieHellman({ privateKey: createPrivateKey(recipientKeyPem), publicKey: createPublicKey({ key: Buffer.from(sealed.epk, 'base64'), format: 'der', type: 'spki' }) });
  const key = Buffer.from(hkdfSync('sha256', secret, Buffer.alloc(0), SEAL_INFO, 32));
  const ct = Buffer.from(sealed.ct, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(sealed.nonce, 'base64'));
  decipher.setAAD(sealAad({ ...ctx, ts: sealed.ts }));
  decipher.setAuthTag(ct.subarray(ct.length - 16));
  return Buffer.concat([decipher.update(ct.subarray(0, ct.length - 16)), decipher.final()]).toString('utf8');
}
