/**
 * B4 — "recreate required" detection for the STATIC part of an instance.
 *
 * Traefik reads traefik.yml (entrypoints, certificatesResolvers = ACME email /
 * challenge / DNS provider, api, metrics) and its environment (the OVH_* credential
 * injected into the emitter) only at container start. The API rewrites traefik.yml
 * on every apply, so a static change was applied silently without effect until the
 * container was recreated — the root of the B1 ambiguity.
 *
 * Mechanism, no schema change: at container creation two labels record what the
 * container was started with (hash of the traefik.yml just written, fingerprint of
 * the injected credential). Status time recomputes both from the current state and
 * compares. Containers created before this lot carry no label: the fallback is the
 * generated file's mtime vs the container's StartedAt (traefik.yml is now written
 * only when its content changed, so mtime means "static content changed").
 */
import crypto from 'crypto';
import { isAcmeEmitter, type AcmeEmitterInstance } from './acmeEmitter.js';
import { needsDnsResolver, type InstanceCertScope } from './acmeModes.js';
import type { CredentialContext } from './composeGenerator.js';

export const STATIC_HASH_LABEL = 'traefik-manager.static-hash';
export const ENV_FINGERPRINT_LABEL = 'traefik-manager.env-fingerprint';

export function hashText(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex');
}

/**
 * What identifies the credential baked into the container env: id + updatedAt
 * (rotation bumps updatedAt). Never the secret values. 'none' when the instance
 * receives no OVH_* (not an emitter, or HTTP challenge, or no credential).
 */
export function envFingerprint(ctx: CredentialContext, instance: AcmeEmitterInstance & InstanceCertScope): string {
  // Same predicate as composeGenerator.buildDnsEnvVars (A2: needs a DNS_WILDCARD domain).
  const injected = isAcmeEmitter(instance) && ctx.globalSettings?.acmeChallengeType === 'DNS' && !!ctx.ovhCredential && needsDnsResolver(instance);
  if (!injected || !ctx.ovhCredential) return hashText('none');
  const cred = ctx.ovhCredential as { id?: string; updatedAt?: Date | string | null };
  const updated = cred.updatedAt instanceof Date ? cred.updatedAt.toISOString() : String(cred.updatedAt ?? '');
  return hashText(`${cred.id ?? ''}:${updated}`);
}

export type DriftReason = 'static-config' | 'credential-env';

export interface StaticDrift {
  /** null = cannot tell (no label, no mtime). */
  recreateRequired: boolean | null;
  reasons: DriftReason[];
  detectedBy: 'labels' | 'mtime' | null;
}

export interface DriftInput {
  labels: Record<string, string> | undefined | null;
  desiredStaticHash: string | null;
  desiredEnvFingerprint: string;
  /** Container State.StartedAt (ISO). */
  startedAt: string | Date | null | undefined;
  /** mtime of the generated traefik.yml, when readable. */
  traefikYmlMtime: Date | null;
}

export function evaluateStaticDrift(i: DriftInput): StaticDrift {
  const labelStatic = i.labels?.[STATIC_HASH_LABEL];
  const labelEnv = i.labels?.[ENV_FINGERPRINT_LABEL];
  if (labelStatic && labelEnv) {
    const reasons: DriftReason[] = [];
    if (i.desiredStaticHash && i.desiredStaticHash !== labelStatic) reasons.push('static-config');
    if (i.desiredEnvFingerprint !== labelEnv) reasons.push('credential-env');
    return { recreateRequired: reasons.length > 0, reasons, detectedBy: 'labels' };
  }
  // Legacy container (created before the labels existed): file newer than the process.
  if (i.traefikYmlMtime && i.startedAt) {
    const started = new Date(i.startedAt).getTime();
    if (!Number.isNaN(started)) {
      const stale = i.traefikYmlMtime.getTime() > started;
      return { recreateRequired: stale, reasons: stale ? ['static-config'] : [], detectedBy: 'mtime' };
    }
  }
  return { recreateRequired: null, reasons: [], detectedBy: null };
}
