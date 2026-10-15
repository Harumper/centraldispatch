// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * WAF image — the ONE pinned reference (Track 1, lot 1).
 *
 * The WAF runs the upstream OWASP image directly, pinned by DIGEST: an immutable
 * reference, so "the image is present locally" means "the exact pinned image is
 * present" — no floating tag can drift under a running WAF, and every recreate
 * lands on the same bits. Our former docker/waf/Dockerfile only set ENV and a
 * HEALTHCHECK, both overridden at container creation (wafConfigGenerator), so the
 * upstream image is functionally identical — and there is no second registry
 * (CI vs default) to diverge.
 *
 * Bumping the WAF = updating WAF_IMAGE_PIN (digest + the versions read from that
 * image) in a CD release; each WAF then shows "update available" until an
 * operator recreates it (redeploy).
 */

import Docker from 'dockerode';

const docker: Docker = new Docker({ socketPath: '/var/run/docker.sock' });

/**
 * Versions read from the pinned image itself (15 Oct 2026):
 * crs-setup.conf header "OWASP CRS ver.4.30.0", /usr/local/modsecurity/lib/
 * libmodsecurity.so.3.0.17, image created 2026-10-05 (Docker Hub tag
 * 4.30.0-nginx-alpine-202610051210, multi-arch index digest).
 */
export const WAF_IMAGE_PIN = {
  repository: 'owasp/modsecurity-crs',
  tag: '4.30.0-nginx-alpine-202610051210',
  digest: 'sha256:f12da37e72e29d1f06e7e829780f1016606d0799eac2966e58ef3819a3d30a50',
  crsVersion: '4.30.0',
  modsecVersion: '3.0.17',
  imageDate: '2026-10-05',
} as const;

export interface WafImageTarget {
  /** `repo@sha256:…` — never `repo:tag@sha256:…`: dockerode splits a ref on '@' first,
   *  so a tag in front of the digest would reach the Docker API as fromImage=repo:tag. */
  ref: string;
  digest: string;
  /** Display only. Null for an operator override: we only vouch for our own pin. */
  tag: string | null;
  crsVersion: string | null;
  modsecVersion: string | null;
  imageDate: string | null;
  source: 'pinned' | 'override';
}

const DIGEST_RE = /@(sha256:[a-f0-9]{64})$/;

/** Digest of a `repo[:tag]@sha256:…` reference, null for a tag-only reference. */
export function digestOf(ref: string | null | undefined): string | null {
  return ref?.match(DIGEST_RE)?.[1] ?? null;
}

/** `repo[:tag]@digest` → `repo@digest` (a ':' after the last '/' is a tag, not a registry port). */
function withoutTag(ref: string): string {
  const [name, digest] = ref.split('@');
  const slash = name.lastIndexOf('/');
  const colon = name.lastIndexOf(':');
  return `${colon > slash ? name.slice(0, colon) : name}@${digest}`;
}

let warnedOverride = false;

/**
 * The image every WAF must run. WAF_IMAGE may override it (private mirror) but
 * ONLY digest-pinned: a tag-only override is ignored — it would bring back the
 * floating, never-updated image this module exists to end.
 */
export function wafImageTarget(env: string | undefined = process.env.WAF_IMAGE): WafImageTarget {
  const override = env?.trim();
  const overrideDigest = digestOf(override);
  if (override && overrideDigest) {
    return { ref: withoutTag(override), digest: overrideDigest, tag: null, crsVersion: null, modsecVersion: null, imageDate: null, source: 'override' };
  }
  if (override && !warnedOverride) {
    warnedOverride = true;
    console.warn(`[WafService] WAF_IMAGE="${override}" is not digest-pinned (…@sha256:…) — ignored, using the built-in pin`);
  }
  const { repository, tag, digest, crsVersion, modsecVersion, imageDate } = WAF_IMAGE_PIN;
  return { ref: `${repository}@${digest}`, digest, tag, crsVersion, modsecVersion, imageDate, source: 'pinned' };
}

/**
 * Make sure the target image is local BEFORE anything is torn down: a recreate
 * must never remove the running WAF and then fail to pull its replacement (the
 * Master would route to a dead WAF). Pull-if-absent is exact here — the ref is
 * a digest, so a present image IS the pinned one.
 */
export async function ensureWafImage(ref: string): Promise<void> {
  try {
    await docker.getImage(ref).inspect();
    return;
  } catch (err: unknown) {
    if ((err as { statusCode?: number }).statusCode !== 404) throw err;
  }
  console.log(`[WafService] Pulling image ${ref}...`);
  await new Promise<void>((resolve, reject) => {
    docker.pull(ref, (pullErr: Error | null, stream: NodeJS.ReadableStream) => {
      if (pullErr) return reject(pullErr);
      docker.modem.followProgress(stream, (progressErr: Error | null) => {
        if (progressErr) return reject(progressErr);
        console.log(`[WafService] Image ${ref} pulled`);
        resolve();
      });
    });
  });
}

export interface WafImageState {
  /** Reference the running container was created from (docker inspect Config.Image). */
  running: string | null;
  runningDigest: string | null;
  target: WafImageTarget;
  /** True only when the container provably runs the target digest. */
  upToDate: boolean;
}

/** Compare a container's image reference with the target (pure — testable). */
export function wafImageState(runningRef: string | null, target: WafImageTarget = wafImageTarget()): WafImageState {
  const runningDigest = digestOf(runningRef);
  return { running: runningRef, runningDigest, target, upToDate: runningDigest === target.digest };
}
