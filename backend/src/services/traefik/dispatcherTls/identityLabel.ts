// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C2 — the broker identity a Dispatcher's container was created with, as a container label: a
 * hash of the secret it received (never the secret). Compared with the identity's CURRENT secret
 * (certBrokerHooks.identityState): a rotation (a changed ENCRYPTION_KEY) is a visible drift and an
 * automatic recreate, not a silent 401 at the next renewal.
 */
import { createHash } from 'node:crypto';

export const BROKER_IDENTITY_LABEL = 'centraldispatch.broker-identity';

export const brokerSecretHash = (secret: string): string => createHash('sha256').update(`cd-broker:${secret}`).digest('hex').slice(0, 16);

/** The label value from a container's env (HTTPREQ_PASSWORD), or null when it uses no broker. */
export function brokerIdentityLabel(env: string[]): string | null {
  const secret = env.find((e) => e.startsWith('HTTPREQ_PASSWORD='))?.slice('HTTPREQ_PASSWORD='.length);
  return secret ? brokerSecretHash(secret) : null;
}
