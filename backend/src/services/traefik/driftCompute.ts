// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Desired static state vs what the container was created with. Extracted from
 * containerLifecycle (Q1); same computation, consumed by getInstanceStatus.
 */
import path from 'path';
import fs from 'fs/promises';
import Docker from 'dockerode';
import prisma from '../../config/database.js';
import { CONFIG_BASE_PATH } from './dockerClient.js';
import { evaluateStaticDrift, envFingerprint, hashText, type StaticDrift } from './staticDrift.js';
import { loadExtraCredentials } from './extraCredentials.js';
import { certBrokerHooks } from '../../eeRegistry.js';
import { BROKER_IDENTITY_LABEL } from './dispatcherTls/identityLabel.js';
import { brokerAvailable, TERMINATED_BY_DISPATCHER_WHERE } from './dispatcherTls/termination.js';

/** Desired static state vs what the container was created with (labels), legacy fallback on mtime. */
export async function computeStaticDrift(instance: { id: string; role: string; parentId: string | null; containerName: string }, inspect: Docker.ContainerInspectInfo): Promise<StaticDrift> {
  const staticPath = path.join(CONFIG_BASE_PATH, instance.containerName, 'traefik.yml');
  const [content, stat, settings, withEps] = await Promise.all([
    fs.readFile(staticPath, 'utf-8').catch(() => null),
    fs.stat(staticPath).catch(() => null),
    // Lot C: read FRESH, never the settings cache — a TLS source switch (masterSwitch, possibly the CLI in
    // another process) would otherwise leave this computing the OLD mode: the Master « needs » its ACME
    // credential back, and the drift loops on credential-env after every recreate.
    Promise.resolve().then(() => prisma.appSettings.findUnique({ where: { id: 'default' } })).catch(() => null), // unreadable settings never fail the drift (as before)
    prisma.traefikInstance.findUnique({ where: { id: instance.id }, select: { entryPoints: { select: { routingMode: true, certResolver: true } }, domains: { select: { certMode: true, acmeCredentialId: true, acmeCredential: { select: { provider: true } } } }, children: { select: { wafEnabled: true, domains: { select: { certMode: true, acmeCredentialId: true, acmeCredential: { select: { provider: true } }, tlsTermination: true, tlsTerminationActive: true, certificateType: true } } } } } }),
  ]);
  const ovhCredential = settings?.acmeCredentialId ? await prisma.dnsCredential.findUnique({ where: { id: settings.acmeCredentialId } }).catch(() => null) : null;
  const extraCredentials = withEps ? await loadExtraCredentials(withEps).catch(() => []) : [];
  const desiredEnvFingerprint = envFingerprint({ globalSettings: settings, ovhCredential, extraCredentials }, { role: instance.role, parentId: instance.parentId, entryPoints: withEps?.entryPoints ?? [], domains: withEps?.domains ?? [], children: withEps?.children ?? [] });
  const drift = evaluateStaticDrift({
    labels: inspect.Config?.Labels,
    desiredStaticHash: content === null ? null : hashText(content),
    desiredEnvFingerprint,
    startedAt: inspect.State?.StartedAt,
    traefikYmlMtime: stat?.mtime ?? null,
  });
  return (await brokerIdentityDrift(instance, inspect.Config?.Labels)) ? { ...drift, recreateRequired: true, reasons: [...drift.reasons, 'broker-identity'] } : drift;
}

/**
 * Lot C2 — a Dispatcher whose broker identity changed under it: its secret was rotated (or can no longer
 * be read — it will be at the next build) while the container still holds the old one → every broker
 * call is a 401. Read only (identityState never creates nor rotates).
 */
async function brokerIdentityDrift(instance: { id: string; role: string; parentId: string | null }, labels: Record<string, string> | undefined): Promise<boolean> {
  const hook = certBrokerHooks()?.identityState;
  if (!hook || !brokerAvailable() || instance.role !== 'DISPATCHER' || !instance.parentId) return false;
  // only a Dispatcher that USES the broker now (a stale identity of a former one must not loop recreates)
  const usesIt = await prisma.domain.count({ where: { ...TERMINATED_BY_DISPATCHER_WHERE, traefikId: instance.id, dispatcherCustody: 'ISOLATED', certMode: { not: 'HTTP_PER_HOST' } } });
  if (!usesIt) return false;
  const st = await hook(instance.id).catch(() => null);
  if (!st || st.state === 'none' || st.state === 'revoked') return false; // revoked: no recreate fixes it — reported by status
  return st.state === 'unreadable' || st.secretHash !== (labels?.[BROKER_IDENTITY_LABEL] ?? null);
}

