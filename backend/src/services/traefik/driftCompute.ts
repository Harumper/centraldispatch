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
import { getSettings } from '../appSettingsService.js';
import { evaluateStaticDrift, envFingerprint, hashText, type StaticDrift } from './staticDrift.js';
import { loadExtraCredentials } from './extraCredentials.js';

/** Desired static state vs what the container was created with (labels), legacy fallback on mtime. */
export async function computeStaticDrift(instance: { id: string; role: string; parentId: string | null; containerName: string }, inspect: Docker.ContainerInspectInfo): Promise<StaticDrift> {
  const staticPath = path.join(CONFIG_BASE_PATH, instance.containerName, 'traefik.yml');
  const [content, stat, settings, withEps] = await Promise.all([
    fs.readFile(staticPath, 'utf-8').catch(() => null),
    fs.stat(staticPath).catch(() => null),
    getSettings().catch(() => null),
    prisma.traefikInstance.findUnique({ where: { id: instance.id }, select: { entryPoints: { select: { routingMode: true, certResolver: true } }, domains: { select: { certMode: true, acmeCredentialId: true, acmeCredential: { select: { provider: true } } } }, children: { select: { domains: { select: { certMode: true, acmeCredentialId: true, acmeCredential: { select: { provider: true } } } } } } } }),
  ]);
  const ovhCredential = settings?.acmeCredentialId ? await prisma.dnsCredential.findUnique({ where: { id: settings.acmeCredentialId } }).catch(() => null) : null;
  const extraCredentials = withEps ? await loadExtraCredentials(withEps).catch(() => []) : [];
  const desiredEnvFingerprint = envFingerprint({ globalSettings: settings, ovhCredential, extraCredentials }, { role: instance.role, parentId: instance.parentId, entryPoints: withEps?.entryPoints ?? [], domains: withEps?.domains ?? [], children: withEps?.children ?? [] });
  return evaluateStaticDrift({
    labels: inspect.Config?.Labels,
    desiredStaticHash: content === null ? null : hashText(content),
    desiredEnvFingerprint,
    startedAt: inspect.State?.StartedAt,
    traefikYmlMtime: stat?.mtime ?? null,
  });
}

