/**
 * EXP02-ACME / EXP02-EMITTER — LIVE ports for the wildcard issuer (B2 wiring).
 *
 * INERT in B1: `issueWildcardCertificate` is gated by WILDCARD_ISSUER_ENABLED
 * (OFF by default) and called by NO prod path. The unit tests exercise the pure
 * orchestration (wildcardIssuer.ts) with fakes, not this file — so acme-client is
 * never resolved at test time. The real ACME behaviour is validated at B2 (staging).
 *
 * Reuse, no new secret location: the OVH port goes through `ovhService`, which
 * already holds the single decrypted credential AND bundles the zone refresh
 * (ovhService.ts:140 on create, :176 on delete) — so the emitter never adds a
 * separate refresh.
 */
import { Resolver } from 'node:dns/promises';
import ovhService from '../ovhService.js';
import prisma from '../../config/database.js';
import {
  issueWildcard,
  WILDCARD_ISSUER_ENABLED,
  LETSENCRYPT_STAGING_DIRECTORY,
  type OvhTxtPort,
  type AcmePort,
  type PropagationProbe,
} from './wildcardIssuer.js';

const ZONE = process.env.EXP02_WILDCARD_ZONE || 'example.test';
const WILDCARD = `*.${ZONE}`;
const CHALLENGE_SUB = '_acme-challenge';
const PUBLIC_RESOLVERS = ['1.1.1.1', '8.8.8.8'];

/** OVH TXT port over ovhService (create/delete both refresh the zone). */
export function buildOvhTxtPort(credential: Parameters<typeof ovhService.createDnsRecord>[0]): OvhTxtPort {
  return {
    async createChallengeTxt(value) {
      const rec = await ovhService.createDnsRecord(credential, ZONE, {
        subdomain: CHALLENGE_SUB, fieldType: 'TXT', target: value, ttl: 60,
      });
      if (rec.id == null) throw new Error('OVH createDnsRecord returned no id');
      return { id: rec.id };
    },
    async deleteChallengeTxt(id) {
      await ovhService.deleteDnsRecord(credential, ZONE, id);
    },
    async purgeChallengeTxt() {
      const records = await ovhService.getDnsRecords(credential, ZONE);
      for (const r of records) {
        if (r.subdomain === CHALLENGE_SUB && r.type === 'TXT') {
          await ovhService.deleteDnsRecord(credential, ZONE, r.id).catch(() => { /* best-effort purge */ });
        }
      }
    },
  };
}

/**
 * TXT probe against the zone's AUTHORITATIVE NS (not a recursive/system resolver).
 * A recursive resolver can negative-cache the NXDOMAIN of `_acme-challenge` while
 * it propagates → the poll would loop, or worse validate against a stale/negative
 * cache. Querying the authoritative servers directly bypasses every cache layer.
 * The public resolvers are used ONLY to discover the (stable) NS records.
 */
export function buildPropagationProbe(): PropagationProbe {
  let authoritative: Resolver | null = null;

  async function getAuthoritativeResolver(): Promise<Resolver> {
    if (authoritative) return authoritative;
    const bootstrap = new Resolver();
    bootstrap.setServers(PUBLIC_RESOLVERS);
    const nsHosts = await bootstrap.resolveNs(ZONE);
    const ips: string[] = [];
    for (const host of nsHosts) {
      ips.push(...await bootstrap.resolve4(host).catch(() => []));
    }
    if (ips.length === 0) throw new Error(`no authoritative NS IP resolved for ${ZONE}`);
    const r = new Resolver();
    r.setServers(ips); // query the authoritative servers directly — no cache
    authoritative = r;
    return r;
  }

  return {
    async resolveChallengeTxt() {
      const resolver = await getAuthoritativeResolver();
      const chunks = await resolver.resolveTxt(`${CHALLENGE_SUB}.${ZONE}`);
      return chunks.map(parts => parts.join('')); // TXT is chunked; join to the full value
    },
  };
}

/** ACME port over acme-client (real protocol). Exercised at B2 staging, not B1 tests. */
export async function buildAcmePort(directoryUrl: string): Promise<AcmePort> {
  const acme = await import('acme-client');
  const accountKey = await acme.crypto.createPrivateKey();
  const client = new acme.Client({ directoryUrl, accountKey });
  const [privateKey, csr] = await acme.crypto.createCsr({ commonName: WILDCARD, altNames: [WILDCARD] });

  let order: unknown;
  let dnsChallenge: import('acme-client').Challenge;

  return {
    async prepareOrder() {
      // EXP02-ACME — APEX DECISION (B2): `*.example.test` does NOT match the bare
      // apex `example.test`. Wildcard-only here. If a service is served on the
      // apex over TLS (even an apex→www redirect), B3 would break it silently → then
      // add `{ type:'dns', value: ZONE }` to identifiers AND extend the orchestration
      // to publish BOTH key-authorizations as two TXT under `_acme-challenge.<zone>`
      // (wildcard + apex authorizations share the record name). Prerequisite: confirm
      // apex-service existence from the Domain/route data (not verifiable here).
      order = await client.createOrder({ identifiers: [{ type: 'dns', value: WILDCARD }] });
      const authorizations = await client.getAuthorizations(order);
      const challenge = authorizations[0]?.challenges.find(c => c.type === 'dns-01');
      if (!challenge) throw new Error('no dns-01 challenge offered by ACME');
      dnsChallenge = challenge;
      const dnsTxtValue = await client.getChallengeKeyAuthorization(challenge);
      return { dnsTxtValue };
    },
    async finalizeOrder() {
      await client.completeChallenge(dnsChallenge);
      await client.waitForValidStatus(dnsChallenge);
      await client.finalizeOrder(order, csr);
      const certificate = await client.getCertificate(order);
      return { certificate, privateKey: privateKey.toString() };
    },
  };
}

/**
 * Top-level entry (B2): assemble live ports and run one issuance against STAGING.
 * INERT in B1 — gated by the flag, called by no prod path. Returns cert+key in
 * memory; does NOT write /certs (that is B3).
 */
export async function issueWildcardCertificate(): Promise<{ certificate: string; privateKey: string }> {
  if (!WILDCARD_ISSUER_ENABLED) {
    throw new Error('EXP02-EMITTER disabled (set EXP02_WILDCARD_ISSUER=1 to enable — B2)');
  }
  const settings = await prisma.appSettings.findUnique({ where: { id: 'default' } });
  if (!settings?.ovhCredentialId) throw new Error('no OVH credential configured for ACME');
  const credential = await prisma.ovhCredential.findUnique({ where: { id: settings.ovhCredentialId } });
  if (!credential) throw new Error('OVH credential not found');

  const directoryUrl = process.env.EXP02_ACME_DIRECTORY || LETSENCRYPT_STAGING_DIRECTORY;
  const acmePort = await buildAcmePort(directoryUrl);
  return issueWildcard(
    { ovh: buildOvhTxtPort(credential), acme: acmePort, probe: buildPropagationProbe() },
    { logger: (m) => console.log(m) },
  );
}
