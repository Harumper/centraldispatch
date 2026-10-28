// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot E1 — the CENTRAL key push is SEALED to the agent (option A): the private key of the service certificate never
 * travels in clear in a frame. ECIES over P-256, std-lib only, the agent's half being the key of ITS mTLS client
 * certificate (generated on the backend; the agents' CA declares keyAgreement on it) — read from the very connection
 * the push goes on, re-checked at every frame (lot C3). Useless to any other agent or any middle (an SNI passthrough).
 * NOT covered (intrinsic to CENTRAL, accepted in D1): CentralDispatch generates the key and holds it in memory.
 *
 * Contract v1 (the agent's open.go mirrors it; a shared vector pins it):
 *   ECDH(ephemeral, recipient) → HKDF-SHA256(salt = none, info = SEAL_INFO, 32 bytes) → AES-256-GCM (12-byte nonce),
 *   AAD = "cd-agent-seal-v1\n<agentId>\n<deploymentId>\n<certificate fingerprint>\n<ts>" (UTF-8),
 *   sealed = { v: 1, rcpt: base64url(SHA-256(recipient SPKI DER)), epk: base64(ephemeral SPKI DER),
 *              nonce: base64, ct: base64(ciphertext ‖ GCM tag), ts: epoch milliseconds }.
 */
import { createCipheriv, createHash, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes, X509Certificate, type KeyObject } from 'node:crypto';
import * as x509 from '@peculiar/x509';

export const SEAL_INFO = 'centraldispatch/agent-seal/v1';
export interface Sealed { v: 1; rcpt: string; epk: string; nonce: string; ct: string; ts: number }
export interface SealRecipient { key: KeyObject; rcpt: string }
export interface SealContext { agentId: string; deploymentId: string; fingerprint: string; ts: number }

/** The additional data the seal is bound to: the agent, the deployment, the certificate, the moment. */
export const sealAad = (c: SealContext): Buffer =>
  Buffer.from(['cd-agent-seal-v1', c.agentId, c.deploymentId, c.fingerprint, String(c.ts)].join('\n'), 'utf8');

export const rcptOf = (key: KeyObject): string => createHash('sha256').update(key.export({ type: 'spki', format: 'der' })).digest('base64url');

/** The sealing half of a connection's client certificate: a P-256 key declared for keyAgreement — else null (no push). */
export function recipientOf(certDer: Buffer | undefined): SealRecipient | null {
  if (!certDer?.length) return null;
  try {
    const usage = new x509.X509Certificate(new Uint8Array(certDer)).getExtension(x509.KeyUsagesExtension);
    if (!usage || !(usage.usages & x509.KeyUsageFlags.keyAgreement)) return null;
    const key = new X509Certificate(certDer).publicKey;
    if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') return null;
    return { key, rcpt: rcptOf(key) };
  } catch { return null; }
}

/** Seal `keyPem` for `recipient`, bound to `ctx`. The ephemeral key lives for this call only. */
export function sealForAgent(recipient: SealRecipient, keyPem: string, ctx: SealContext): Sealed {
  const eph = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const secret = diffieHellman({ privateKey: eph.privateKey, publicKey: recipient.key });
  const key = Buffer.from(hkdfSync('sha256', secret, Buffer.alloc(0), SEAL_INFO, 32));
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(sealAad(ctx));
  const ct = Buffer.concat([cipher.update(keyPem, 'utf8'), cipher.final(), cipher.getAuthTag()]);
  return { v: 1, rcpt: recipient.rcpt, epk: eph.publicKey.export({ type: 'spki', format: 'der' }).toString('base64'), nonce: nonce.toString('base64'), ct: ct.toString('base64'), ts: ctx.ts };
}
