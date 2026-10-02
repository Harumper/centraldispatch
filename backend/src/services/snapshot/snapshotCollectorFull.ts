// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Level=full extras: users, OVH credentials, local certificates, DynHost configs.
 *
 * These buckets carry secrets. They are ONLY populated when the snapshot is
 * going to be encrypted (level=full). Every caller must ensure the resulting
 * `data.json` is written encrypted.
 *
 * Credentials stay in their encrypted-at-column-level form from the DB: we do
 * NOT decrypt them here. On restore the same `ENCRYPTION_KEY` will be used to
 * decrypt them when reading.
 */
import prisma from '../../config/database.js';
import type { SnapshotPayload } from './types.js';

export async function collectFullExtras(): Promise<Pick<SnapshotPayload,
  'users' | 'ovhCredentials' | 'dynhostConfigs'>> {
  const [users, creds, dyn] = await Promise.all([
    prisma.user.findMany(),
    prisma.dnsCredential.findMany(),
    prisma.dynHostConfig.findMany({ include: { domain: { select: { name: true } } } }),
  ]);

  return {
    users: users.map(u => ({
      email: u.email,
      name: u.name,
      keycloakId: u.keycloakId,
      role: u.role,
      status: u.status,
      keycloakRoles: u.keycloakRoles,
      useKeycloakRole: u.useKeycloakRole,
    })),
    // Key kept as `ovhCredentials` so pre-L1 snapshots restore; rows may be any provider.
    ovhCredentials: creds.map(c => ({
      name: c.name,
      provider: c.provider,
      apiToken: c.apiToken,           // already column-level encrypted
      zoneApiToken: c.zoneApiToken,   // already column-level encrypted
      appKey: c.appKey,
      appSecret: c.appSecret,        // already column-level encrypted
      consumerKey: c.consumerKey,    // already column-level encrypted
      endpoint: c.endpoint,
      isActive: c.isActive,
    })),
    dynhostConfigs: dyn.map(d => ({
      domainName: d.domain.name,
      provider: d.provider,
      hostname: d.hostname,
      username: d.username,          // already column-level encrypted
      password: d.password,          // already column-level encrypted
      enabled: d.enabled,
      checkInterval: d.checkInterval,
    })),
  };
}
