// SPDX-License-Identifier: AGPL-3.0-or-later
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
import { prismaChallengeStore } from './challengeStorePrisma.js';
import { prismaAcmeAccountStore } from './acmeAccountPrisma.js';
import { ensureAccount, type AcmeRegistrar } from './acmeAccount.js';
import { makeOvhTxtPort, type OvhLowLevelOps } from './ovhTxtPort.js';
import {
  issueWildcard,
  valuesOnAllNameservers,
  WILDCARD_ISSUER_ENABLED,
  LETSENCRYPT_STAGING_DIRECTORY,
  type AcmePort,
  type PropagationProbe,
} from './wildcardIssuer.js';

const ZONE = process.env.EXP02_WILDCARD_ZONE || 'example.com';
const WILDCARD = `*.${ZONE}`;
const CHALLENGE_SUB = '_acme-challenge';
const PUBLIC_RESOLVERS = ['1.1.1.1', '8.8.8.8'];

/** Live OVH ops over ovhService (holds the single decrypted credential + refresh). */
export function ovhServiceOps(credential: Parameters<typeof ovhService.createDnsRecord>[0]): OvhLowLevelOps {
  return {
    async createTxt(value) {
      const rec = await ovhService.createDnsRecord(credential, ZONE, {
        subdomain: CHALLENGE_SUB, fieldType: 'TXT', target: value, ttl: 60,
      });
      if (rec.id == null) throw new Error('OVH createDnsRecord returned no id');
      return rec.id;
    },
    async deleteByValue(value) {
      // List the zone but delete ONLY the _acme-challenge TXT whose value matches
      // EXACTLY (OVH may quote TXT targets → strip surrounding quotes on both sides).
      // Idempotent: no match → no-op (record already gone / never created).
      const norm = (s: string): string => s.replace(/^"|"$/g, '');
      const records = await ovhService.getDnsRecords(credential, ZONE);
      for (const r of records) {
        if (r.subdomain === CHALLENGE_SUB && r.type === 'TXT' && norm(r.value) === norm(value)) {
          await ovhService.deleteDnsRecord(credential, ZONE, r.id);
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
  let nsIps: string[] | null = null;

  async function getNameserverIps(): Promise<string[]> {
    if (nsIps) return nsIps;
    const bootstrap = new Resolver();
    bootstrap.setServers(PUBLIC_RESOLVERS); // public resolvers ONLY to discover the (stable) NS
    const nsHosts = await bootstrap.resolveNs(ZONE);
    const ips: string[] = [];
    for (const host of nsHosts) {
      ips.push(...await bootstrap.resolve4(host).catch(() => []));
    }
    if (ips.length === 0) throw new Error(`no authoritative NS IP resolved for ${ZONE}`);
    nsIps = ips;
    return ips;
  }

  return {
    async resolveChallengeTxt() {
      const ips = await getNameserverIps();
      const name = `${CHALLENGE_SUB}.${ZONE}`;
      // Query EACH authoritative NS individually (setServers([ips]) is failover, not
      // fan-out — so we loop). A value is "propagated" only if it appears on EVERY NS.
      const perNs: string[][] = await Promise.all(ips.map(async ip => {
        const r = new Resolver();
        r.setServers([ip]);
        try {
          const chunks = await r.resolveTxt(name);
          return chunks.map(parts => parts.join('')); // TXT is chunked; join to the full value
        } catch {
          return []; // this NS doesn't see it yet (or errored) → blocks the intersection
        }
      }));
      return valuesOnAllNameservers(perNs); // intersection across all authoritative NS
    },
  };
}

/** ACME port over acme-client (real protocol). Exercised at B2 staging, not B1 tests. */
export async function buildAcmePort(directoryUrl: string): Promise<AcmePort> {
  const acme = await import('acme-client');
  const email = process.env.EXP02_ACME_ACCOUNT_EMAIL || 'acme@example.com';

  // EXP02-ACME: lazy-register (or reuse) an account for THIS directory. Persisted +
  // encrypted, keyed by directoryUrl → staging and prod accounts never mix.
  const registrar: AcmeRegistrar = {
    async generateKey() { return (await acme.crypto.createPrivateKey()).toString(); },
    async register(accountKeyPem, existingUrl) {
      const c = new acme.Client({ directoryUrl, accountKey: accountKeyPem, accountUrl: existingUrl ?? undefined });
      await c.createAccount({ termsOfServiceAgreed: true, contact: [`mailto:${email}`] });
      return { accountUrl: c.getAccountUrl() };
    },
  };
  const { accountKeyPem, accountUrl } = await ensureAccount(prismaAcmeAccountStore(), registrar, directoryUrl);

  const client = new acme.Client({ directoryUrl, accountKey: accountKeyPem, accountUrl });
  // EXP02-ACME — APEX (B2): wildcard + bare apex. `*.example.com` does NOT match
  // `example.com`, so the apex is a separate SAN + a separate DNS-01 authorization.
  // Both authorizations resolve to the SAME record name `_acme-challenge.example.com`
  // → two distinct TXT values published simultaneously (handled by the OVH port).
  const [privateKey, csr] = await acme.crypto.createCsr({ commonName: WILDCARD, altNames: [WILDCARD, ZONE] });

  let order: unknown;
  let dnsChallenges: import('acme-client').Challenge[] = [];

  return {
    async prepareOrder() {
      order = await client.createOrder({
        identifiers: [{ type: 'dns', value: WILDCARD }, { type: 'dns', value: ZONE }],
      });
      const authorizations = await client.getAuthorizations(order);
      dnsChallenges = [];
      const dnsTxtValues: string[] = [];
      for (const authz of authorizations) {
        const challenge = authz.challenges.find(c => c.type === 'dns-01');
        if (!challenge) throw new Error('no dns-01 challenge offered for an authorization');
        dnsChallenges.push(challenge);
        dnsTxtValues.push(await client.getChallengeKeyAuthorization(challenge));
      }
      return { dnsTxtValues };
    },
    async finalizeOrder() {
      // Notify + wait for EVERY authorization to become valid before finalizing.
      for (const challenge of dnsChallenges) await client.completeChallenge(challenge);
      for (const challenge of dnsChallenges) await client.waitForValidStatus(challenge);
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
  if (!settings?.acmeCredentialId) throw new Error('no OVH credential configured for ACME');
  const credential = await prisma.dnsCredential.findUnique({ where: { id: settings.acmeCredentialId } });
  if (!credential) throw new Error('OVH credential not found');

  // EXP02-ACME — B2 is STAGING-ONLY (hard guard): a prod run by mistake burns the
  // real Let's Encrypt rate-limit. B3 relaxes this when it writes /certs.
  const directoryUrl = process.env.EXP02_ACME_DIRECTORY || LETSENCRYPT_STAGING_DIRECTORY;
  if (directoryUrl !== LETSENCRYPT_STAGING_DIRECTORY) {
    throw new Error(`EXP02 B2 refuses a non-staging ACME directory (${directoryUrl}) — staging only`);
  }
  const acmePort = await buildAcmePort(directoryUrl);
  const ovhPort = makeOvhTxtPort(ovhServiceOps(credential), prismaChallengeStore(ZONE));
  return issueWildcard(
    { ovh: ovhPort, acme: acmePort, probe: buildPropagationProbe() },
    { logger: (m) => console.log(m) },
  );
}
