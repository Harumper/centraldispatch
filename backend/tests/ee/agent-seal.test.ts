// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot E1 — the CENTRAL key push sealed to the agent (option A, contract v1): a seal opens with the agent's key only,
 * bound to its context (agent, deployment, certificate, moment); only a P-256 key declared for keyAgreement is a
 * recipient (else no push at all — never in clear); the shared vector (produced once by sealForAgent, replayed by the
 * Go agent) opens here, and stays byte-identical to the agent's copy when the repository is at hand.
 */
import { describe, it, expect } from '@jest/globals';
import { webcrypto, generateKeyPairSync } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import * as x509 from '@peculiar/x509';
import { recipientOf, sealForAgent, rcptOf } from '../../src/ee/agent/agentSeal.js';
import { openSeal } from './helpers/openSeal.js';

x509.cryptoProvider.set(webcrypto as unknown as Crypto);
const EC = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' } as const;
async function agentIdentity(usages = x509.KeyUsageFlags.digitalSignature | x509.KeyUsageFlags.keyAgreement) {
  const keys = await webcrypto.subtle.generateKey(EC, true, ['sign', 'verify']);
  const cert = await x509.X509CertificateGenerator.createSelfSigned({ serialNumber: '02', name: 'CN=agent', notBefore: new Date(Date.now() - 60_000), notAfter: new Date(Date.now() + 86_400_000), keys: keys as never, signingAlgorithm: EC, extensions: [new x509.KeyUsagesExtension(usages, true)] });
  const pkcs8 = Buffer.from(await webcrypto.subtle.exportKey('pkcs8', keys.privateKey)).toString('base64').match(/.{1,64}/g)!.join('\n');
  return { der: Buffer.from(cert.rawData), keyPem: `-----BEGIN PRIVATE KEY-----\n${pkcs8}\n-----END PRIVATE KEY-----\n` };
}
const ctx = { agentId: 'a1', deploymentId: 'd1', fingerprint: 'f'.repeat(64) };
const SERVICE_KEY = '-----BEGIN PRIVATE KEY-----\nSERVICE\n-----END PRIVATE KEY-----\n';

describe('agent seal (lot E1)', () => {
  it('opens with the agent\'s key: the service key comes back; the frame field carries no clear key', async () => {
    const a = await agentIdentity();
    const sealed = sealForAgent(recipientOf(a.der)!, SERVICE_KEY, { ...ctx, ts: 1_000 });
    expect(openSeal(a.keyPem, sealed, ctx)).toBe(SERVICE_KEY);
    expect(JSON.stringify(sealed)).not.toContain('SERVICE');
    expect(sealed).toMatchObject({ v: 1, ts: 1_000, rcpt: recipientOf(a.der)!.rcpt });
    expect(Buffer.from(sealed.nonce, 'base64')).toHaveLength(12);
  });

  it('another agent\'s key, a changed context (agent, deployment, certificate, moment), a tampered ciphertext: refused', async () => {
    const a = await agentIdentity(); const b = await agentIdentity();
    const sealed = sealForAgent(recipientOf(a.der)!, SERVICE_KEY, { ...ctx, ts: 1_000 });
    expect(() => openSeal(b.keyPem, sealed, ctx)).toThrow();
    for (const other of [{ ...ctx, agentId: 'a2' }, { ...ctx, deploymentId: 'd2' }, { ...ctx, fingerprint: 'e'.repeat(64) }]) expect(() => openSeal(a.keyPem, sealed, other)).toThrow();
    expect(() => openSeal(a.keyPem, { ...sealed, ts: 1_001 }, ctx)).toThrow();
    const ct = Buffer.from(sealed.ct, 'base64'); ct[0] ^= 1;
    expect(() => openSeal(a.keyPem, { ...sealed, ct: ct.toString('base64') }, ctx)).toThrow();
  });

  it('a recipient is a P-256 key declared for keyAgreement — nothing else (no key, no usage, RSA → none: no push)', async () => {
    expect(recipientOf(undefined)).toBeNull();
    expect(recipientOf((await agentIdentity(x509.KeyUsageFlags.digitalSignature)).der)).toBeNull();
    const rsaKeys = await webcrypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
    const rsa = await x509.X509CertificateGenerator.createSelfSigned({ serialNumber: '03', name: 'CN=rsa', notBefore: new Date(), notAfter: new Date(Date.now() + 86_400_000), keys: rsaKeys as never, signingAlgorithm: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, extensions: [new x509.KeyUsagesExtension(x509.KeyUsageFlags.keyAgreement | x509.KeyUsageFlags.digitalSignature, true)] });
    expect(recipientOf(Buffer.from(rsa.rawData))).toBeNull();
    expect(recipientOf(Buffer.from('not a certificate'))).toBeNull();
    const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    expect(rcptOf(publicKey)).toMatch(/^[A-Za-z0-9_-]{43}$/); // base64url SHA-256, no padding
  });

  it('the shared vector (contract v1) opens; it is the agent\'s copy, byte for byte', () => {
    const raw = readFileSync(new URL('./fixtures/agent-seal-v1.json', import.meta.url), 'utf8');
    const v = JSON.parse(raw) as { recipientKeyPem: string; recipientCertDer: string; context: typeof ctx; sealed: Parameters<typeof openSeal>[1]; plaintext: string };
    expect(openSeal(v.recipientKeyPem, v.sealed, v.context)).toBe(v.plaintext);
    expect(recipientOf(Buffer.from(v.recipientCertDer, 'base64'))!.rcpt).toBe(v.sealed.rcpt);
    const goCopy = new URL('../../../ee/agent/internal/agent/testdata/seal-v1.json', import.meta.url);
    if (existsSync(goCopy)) expect(readFileSync(goCopy, 'utf8')).toBe(raw); // CI checks out the repository; the dev API container only mounts backend/
  });
});
