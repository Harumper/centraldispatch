// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// Image Digest Service
// Compares a container's local image digest against the registry in the SAME
// digest namespace (see registryDigest.ts). The previous version compared a
// local config digest against a remote INDEX manifest digest — two different
// SHA-256 spaces that can never be equal, i.e. a permanent false "update
// available". This module fixes that comparison; it does NOT change scan or
// auto-update behaviour (that is Lot A/B).
// ===========================================

import Docker from 'dockerode';
import {
  resolveRemoteIndexDigest,
  resolveRemoteConfigDigest,
  type Platform
} from './registryDigest.js';

const docker: Docker = new Docker({ socketPath: '/var/run/docker.sock' });

type UpdateStatus = 'update-available' | 'up-to-date' | 'indeterminate';

interface UpdateCheckResult {
  updateAvailable: boolean;               // = (status === 'update-available'); kept for back-compat
  status: UpdateStatus;
  reason: string | null;                  // why indeterminate, or extra context
  localDigest: string | null;
  remoteDigest: string | null;
  comparison: 'index' | 'config' | null;  // which namespace was compared
  error: string | null;                   // kept for back-compat; set on indeterminate
}

interface LocalImageIdentity {
  repoDigest: string | null;   // registry manifest digest from RepoDigests (index namespace)
  configDigest: string;        // docker image `.Id` (config namespace) — always present
  architecture: string;
  os: string;
  imageRef: string;            // tag the container was created from, e.g. "traefik:v3.7.5"
}

function makeResult(
  status: UpdateStatus,
  fields: {
    localDigest?: string | null;
    remoteDigest?: string | null;
    comparison?: 'index' | 'config' | null;
    reason?: string | null;
  }
): UpdateCheckResult {
  const reason = fields.reason ?? null;
  return {
    updateAvailable: status === 'update-available',
    status,
    reason,
    localDigest: fields.localDigest ?? null,
    remoteDigest: fields.remoteDigest ?? null,
    comparison: fields.comparison ?? null,
    error: status === 'indeterminate' ? reason : null
  };
}

/** Pick the RepoDigest whose repository matches the running image, if any. */
function pickRepoDigest(repoDigests: string[], imageRef: string): string | null {
  if (repoDigests.length === 0) return null;
  const repo = imageRef.split('@')[0].split(':')[0];
  const match = repoDigests.find((rd) => rd.split('@')[0].endsWith(repo)) ?? repoDigests[0];
  return match.split('@')[1] ?? null;
}

/** A tag ref we can resolve at the registry (not a bare sha256 pin). */
function looksLikeTag(ref: string): boolean {
  return !!ref && !ref.startsWith('sha256:') && !ref.includes('@sha256:');
}

/**
 * Read the running container's image identity: its RepoDigest (if any), its
 * config digest (always), and its platform — everything needed to compare
 * like-for-like against the registry.
 */
async function getLocalImageIdentity(containerId: string): Promise<LocalImageIdentity | null> {
  try {
    const info = await docker.getContainer(containerId).inspect();
    const imageRef = info.Config?.Image || info.Image;

    const imageInfo = await docker.getImage(info.Image).inspect();
    const repoDigests: string[] = imageInfo.RepoDigests || [];

    return {
      repoDigest: pickRepoDigest(repoDigests, imageRef),
      configDigest: imageInfo.Id,
      architecture: imageInfo.Architecture,
      os: imageInfo.Os,
      imageRef
    };
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error('[ContainerUpdate] Error reading local image identity:', msg);
    return null;
  }
}

/**
 * Check whether a newer image is available, comparing digests in a single namespace:
 *  - RepoDigest present  → compare it to the remote INDEX digest;
 *  - RepoDigest absent   → compare the container's CONFIG digest to the platform
 *                          sub-manifest's config.digest resolved from the running tag.
 * Anything unresolvable yields an explicit `indeterminate` (never a silent false,
 * never the old config-vs-index false positive).
 */
async function checkContainerUpdate(containerId: string, imageName: string): Promise<UpdateCheckResult> {
  const local = await getLocalImageIdentity(containerId);
  if (!local) {
    return makeResult('indeterminate', { reason: 'could not inspect local image' });
  }

  const tagRef = looksLikeTag(imageName) ? imageName : local.imageRef;

  try {
    if (local.repoDigest) {
      const remoteDigest = await resolveRemoteIndexDigest(tagRef);
      if (!remoteDigest) {
        return makeResult('indeterminate', { localDigest: local.repoDigest, reason: 'could not resolve remote index digest' });
      }
      const status: UpdateStatus = local.repoDigest !== remoteDigest ? 'update-available' : 'up-to-date';
      return makeResult(status, { localDigest: local.repoDigest, remoteDigest, comparison: 'index' });
    }

    const platform: Platform = { architecture: local.architecture, os: local.os };
    const { configDigest: remoteDigest, reason } = await resolveRemoteConfigDigest(tagRef, platform);
    if (!remoteDigest) {
      return makeResult('indeterminate', { localDigest: local.configDigest, reason: reason ?? 'could not resolve remote config digest' });
    }
    const status: UpdateStatus = local.configDigest !== remoteDigest ? 'update-available' : 'up-to-date';
    return makeResult(status, { localDigest: local.configDigest, remoteDigest, comparison: 'config' });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(`[ContainerUpdate] Digest check failed for ${tagRef}:`, msg);
    return makeResult('indeterminate', { reason: msg });
  }
}

export { getLocalImageIdentity, checkContainerUpdate };
export type { UpdateCheckResult, UpdateStatus, LocalImageIdentity };
