// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// Registry Digest Resolution
// Resolves remote image digests from a Docker/OCI registry:
//  - the index (manifest-list) digest a tag points to;
//  - the config.digest of the platform-specific sub-manifest.
// Split out of imageDigestService so the comparison logic there stays small and
// the two digest "namespaces" (index manifest vs image config) are explicit.
// ===========================================

import axios from 'axios';

const DOCKER_HUB_REGISTRY = 'registry-1.docker.io';

// Including the manifest-list / image-index media types makes the registry serve
// (and report the digest of) the multi-arch index deterministically, instead of
// relying on Docker Hub's implicit fallback.
const INDEX_ACCEPT = [
  'application/vnd.docker.distribution.manifest.list.v2+json',
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.docker.distribution.manifest.v2+json',
  'application/vnd.oci.image.manifest.v1+json'
].join(', ');

const MANIFEST_ACCEPT = [
  'application/vnd.docker.distribution.manifest.v2+json',
  'application/vnd.oci.image.manifest.v1+json'
].join(', ');

interface ParsedRef { registry: string; repository: string; tag: string; }
interface Platform { architecture: string; os: string; }
interface ManifestEntry { platform?: { architecture?: string; os?: string }; digest: string; }
interface ManifestBody { mediaType?: string; manifests?: ManifestEntry[]; config?: { digest?: string }; }

/** Split "traefik:v3.7.5" or "registry.io/org/img:tag" into registry+repository+tag. */
function parseImageRef(imageName: string): ParsedRef {
  let registry = DOCKER_HUB_REGISTRY;
  let repository = imageName;
  let tag = 'latest';

  if (repository.includes(':')) {
    const parts = repository.split(':');
    repository = parts[0];
    tag = parts[1];
  }
  if (repository.includes('/') && repository.split('/')[0].includes('.')) {
    const parts = repository.split('/');
    registry = parts[0];
    repository = parts.slice(1).join('/');
  }
  if (!repository.includes('/')) {
    repository = `library/${repository}`;
  }
  return { registry, repository, tag };
}

/** Anonymous pull token for Docker Hub; other registries are queried unauthenticated. */
async function getRegistryToken(registry: string, repository: string): Promise<string | null> {
  if (registry !== DOCKER_HUB_REGISTRY) return null;
  const res = await axios.get<{ token: string }>(
    `https://auth.docker.io/token?service=registry.docker.io&scope=repository:${repository}:pull`
  );
  return res.data.token;
}

function authHeaders(token: string | null, accept: string): Record<string, string> {
  const headers: Record<string, string> = { Accept: accept };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

function manifestUrl(registry: string, repository: string, reference: string): string {
  return `https://${registry}/v2/${repository}/manifests/${reference}`;
}

function isIndex(body: ManifestBody): boolean {
  const mt = body?.mediaType || '';
  return mt.includes('manifest.list') || mt.includes('image.index') || Array.isArray(body?.manifests);
}

/**
 * The digest the registry reports for a tag (the multi-arch index digest when the
 * tag points to an index). Same namespace as a container's RepoDigest.
 */
async function resolveRemoteIndexDigest(imageName: string): Promise<string | null> {
  const { registry, repository, tag } = parseImageRef(imageName);
  const token = await getRegistryToken(registry, repository);
  const res = await axios.head(manifestUrl(registry, repository, tag), {
    headers: authHeaders(token, INDEX_ACCEPT)
  });
  return (res.headers['docker-content-digest'] as string | undefined) ?? null;
}

/**
 * The config.digest of the image a tag resolves to, for a specific platform.
 * This is the SAME namespace as a container's local config digest (docker image
 * `.Id`), so the two compare like-for-like even when the container has no
 * RepoDigests. Platform match is STRICT: it never falls back to "the first
 * sub-manifest" (that would compare a foreign architecture).
 */
async function resolveRemoteConfigDigest(
  imageName: string,
  platform: Platform
): Promise<{ configDigest: string | null; reason: string | null }> {
  const { registry, repository, tag } = parseImageRef(imageName);
  const token = await getRegistryToken(registry, repository);

  const index = await axios.get<ManifestBody>(manifestUrl(registry, repository, tag), {
    headers: authHeaders(token, INDEX_ACCEPT)
  });

  let manifest: ManifestBody = index.data;
  if (isIndex(index.data)) {
    const entry = (index.data.manifests || []).find(
      (m) => m.platform?.architecture === platform.architecture && m.platform?.os === platform.os
    );
    if (!entry) {
      return { configDigest: null, reason: `no matching platform ${platform.os}/${platform.architecture} in index` };
    }
    const sub = await axios.get<ManifestBody>(manifestUrl(registry, repository, entry.digest), {
      headers: authHeaders(token, MANIFEST_ACCEPT)
    });
    manifest = sub.data;
  }

  const configDigest = manifest?.config?.digest ?? null;
  if (!configDigest) {
    return { configDigest: null, reason: 'manifest has no config.digest' };
  }
  return { configDigest, reason: null };
}

export { parseImageRef, resolveRemoteIndexDigest, resolveRemoteConfigDigest };
export type { Platform };
