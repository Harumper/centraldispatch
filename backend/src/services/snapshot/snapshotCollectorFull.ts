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
import fs from 'fs/promises';
import prisma from '../../config/database.js';
import type { SnapshotPayload } from './types.js';

async function safeRead(p: string): Promise<string | null> {
  try { return await fs.readFile(p, 'utf-8'); } catch { return null; }
}

export async function collectFullExtras(): Promise<Pick<SnapshotPayload,
  'users' | 'ovhCredentials' | 'localCertificates' | 'dynhostConfigs'>> {
  const [users, creds, certs, dyn] = await Promise.all([
    prisma.user.findMany(),
    prisma.ovhCredential.findMany(),
    prisma.localCertificate.findMany({ include: { domain: { select: { name: true } } } }),
    prisma.dynHostConfig.findMany({ include: { domain: { select: { name: true } } } }),
  ]);

  const certBuckets = await Promise.all(
    certs.map(async c => ({
      domainName: c.domain.name,
      certPath: c.certPath,
      keyPath: c.keyPath,
      expiresAt: c.expiresAt,
      generatedAt: c.generatedAt,
      certPem: await safeRead(c.certPath),
      keyPem: await safeRead(c.keyPath),
    }))
  );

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
    ovhCredentials: creds.map(c => ({
      name: c.name,
      appKey: c.appKey,
      appSecret: c.appSecret,        // already column-level encrypted
      consumerKey: c.consumerKey,    // already column-level encrypted
      endpoint: c.endpoint,
      isActive: c.isActive,
    })),
    localCertificates: certBuckets,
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
