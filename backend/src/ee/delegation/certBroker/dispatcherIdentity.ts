// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot 5 — the broker identity of a Dispatcher terminating TLS (ISOLATED custody, DNS-01): one
 * CertConsumer per Dispatcher (instanceId), created on its first config build, whose perimeter is
 * exactly the Dispatcher's broker domains (re-synced at every build). Its secret is kept ENCRYPTED
 * (ENCRYPTION_KEY) — CD must inject it into the Dispatcher's env — and its hash authenticates the
 * broker calls like any consumer's. A revoked identity yields no env (fail closed: no issuance).
 * The key of the certificate is born on the Dispatcher; the broker only ever writes TXT records.
 */
import prisma from '../../../config/database.js';
import { encrypt, decrypt } from '../../../utils/encryption.js';
import { newSecret, hashSecret } from './consumerToken.js';

export const identityName = (containerName: string) => `dispatcher:${containerName}`;

async function ensureIdentity(instance: { id: string; containerName: string }): Promise<{ id: string; secret: string } | null> {
  const row = await prisma.certConsumer.findUnique({ where: { instanceId: instance.id }, select: { id: true, secretEnc: true, revokedAt: true } });
  if (row?.revokedAt) return null;
  const stored = row ? decrypt(row.secretEnc) : null;
  if (row && stored) return { id: row.id, secret: stored };
  const secret = newSecret(); // first build, or a secret that can no longer be decrypted (rotated ENCRYPTION_KEY)
  const data = { tokenHash: hashSecret(secret), secretEnc: encrypt(secret) };
  const saved = row
    ? await prisma.certConsumer.update({ where: { id: row.id }, data, select: { id: true } })
    : await prisma.certConsumer.create({ data: { ...data, name: identityName(instance.containerName), custody: 'ISOLATED', instanceId: instance.id }, select: { id: true } });
  return { id: saved.id, secret };
}

async function syncPerimeter(consumerId: string, domainIds: string[]): Promise<void> {
  const current = (await prisma.certConsumerDomain.findMany({ where: { consumerId }, select: { domainId: true } })).map((d) => d.domainId).sort();
  const wanted = [...new Set(domainIds)].sort();
  if (current.join() === wanted.join()) return;
  await prisma.$transaction([
    prisma.certConsumerDomain.deleteMany({ where: { consumerId } }),
    prisma.certConsumerDomain.createMany({ data: wanted.map((domainId) => ({ consumerId, domainId })) }),
  ]);
}

/** The lego httpreq env of the Dispatcher; [] when its identity is revoked or cannot be set up. */
export async function dispatcherEnv(instance: { id: string; containerName: string }, domainIds: string[], endpoint: string): Promise<string[]> {
  try {
    const identity = await ensureIdentity(instance);
    if (!identity) { console.warn(`[CertBroker] ${instance.containerName}: identity revoked — no DNS-01 through the broker`); return []; }
    await syncPerimeter(identity.id, domainIds);
    return [`HTTPREQ_ENDPOINT=${endpoint}`, 'HTTPREQ_MODE=RAW', `HTTPREQ_USERNAME=${identity.id}`, `HTTPREQ_PASSWORD=${identity.secret}`];
  } catch (error) {
    console.error(`[CertBroker] ${instance.containerName}: identity not set up:`, (error as Error).message);
    return [];
  }
}
