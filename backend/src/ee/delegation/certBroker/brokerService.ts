// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Cert broker (lot 4) — what a consumer may ask, lego `httpreq` RAW contract ({ domain, token,
 * keyAuth }): the TXT value is computed HERE from the key authorization (base64url SHA-256), so the
 * perimeter is checked on the DOMAIN asked — not on a CNAME-followed record — and a delegated domain
 * still works (the socle's target lookup: hub zone, CNAME delegation, direct credential).
 *  - present: perimeter (else OutOfPerimeter → 403, nothing written), rate limit per consumer (the
 *    socle's limits, counted apart from the socle's own issuance), then the TXT, tracked as THIS
 *    consumer's;
 *  - cleanup: withdraws only this consumer's value;
 *  - an ISOLATED consumer reports its PUBLIC certificate after issuance (names checked against its
 *    perimeter; anything carrying a private key is refused; lot C2: the chain must lead to a trusted
 *    CA — a self-signed certificate is refused): CD never sees its key.
 */
import { createHash } from 'node:crypto';
import { X509Certificate } from 'node:crypto';
import { normalizeNames, baseDomainOf } from '../../../services/certSocle/certNames.js';
import { countAttempts, rateLimitReason, logAttempt, RateLimitedError } from '../../../services/certSocle/rateLimit.js';
import { leafFacts, saveIssued } from '../../../services/certSocle/certStore.js';
import { buildBrokerTxt, type BrokerTxt } from '../../../services/certSocle/dnsPort.js';
import { inPerimeter, type AuthedConsumer } from './consumerService.js';
import { allDomainNames } from '../../../services/certSocle/domainOwnership.js';
import { verifyChain, UntrustedChainError } from '../../../services/certSocle/chainTrust.js';

export const BROKER_DIRECTORY = 'cert-broker'; // rate-limit bucket of brokered challenges (apart from the socle's issuance)
export class OutOfPerimeterError extends Error {}
export class MalformedError extends Error {}

let txtFactory: () => Promise<BrokerTxt> = buildBrokerTxt;
/** Tests and the Pebble bench only: where the TXT goes (a fake DNS instead of OVH / Cloudflare). */
export function setBrokerTxtFactory(f: (() => Promise<BrokerTxt>) | null): void { txtFactory = f ?? buildBrokerTxt; }

const KEY_AUTH = /^[A-Za-z0-9_-]{16,256}\.[A-Za-z0-9_-]{16,256}$/;
export const txtValueOf = (keyAuth: string) => createHash('sha256').update(keyAuth).digest('base64url');

function parse(body: { domain?: unknown; keyAuth?: unknown }): { domain: string; keyAuth: string } {
  const domain = typeof body.domain === 'string' ? body.domain.trim().toLowerCase().replace(/\.$/, '') : '';
  const keyAuth = typeof body.keyAuth === 'string' ? body.keyAuth : '';
  try { normalizeNames([domain]); } catch { throw new MalformedError('invalid domain'); }
  if (!KEY_AUTH.test(keyAuth)) throw new MalformedError('invalid keyAuth');
  return { domain, keyAuth };
}

export async function present(consumer: AuthedConsumer, body: { domain?: unknown; keyAuth?: unknown }): Promise<void> {
  const { domain, keyAuth } = parse(body);
  if (!inPerimeter(domain, consumer.domains, await allDomainNames())) throw new OutOfPerimeterError(domain); // lot C2: the most specific domain
  const baseDomain = baseDomainOf([domain], consumer.domains);
  const refused = rateLimitReason(await countAttempts({ baseDomain, nameKey: domain, directory: BROKER_DIRECTORY, consumerId: consumer.id }), baseDomain);
  if (refused) throw new RateLimitedError(refused);
  const txt = await txtFactory();
  const target = await txt.locate(domain);
  await txt.present(target, txtValueOf(keyAuth), consumer.id);
  await logAttempt({ nameKey: domain, baseDomain, directory: BROKER_DIRECTORY, consumerId: consumer.id, ok: true });
  console.log(`[CertBroker] ${consumer.name}: presented _acme-challenge for ${domain} (${target.via} → ${target.fqdn})`);
}

export async function cleanup(consumer: AuthedConsumer, body: { domain?: unknown; keyAuth?: unknown }): Promise<number> {
  const { domain, keyAuth } = parse(body);
  if (!inPerimeter(domain, consumer.domains, await allDomainNames())) throw new OutOfPerimeterError(domain);
  return (await txtFactory()).withdraw(txtValueOf(keyAuth), consumer.id);
}

/** An ISOLATED consumer's public certificate (chain PEM): stored without any key, under its own directory. */
export async function reportCertificate(consumer: AuthedConsumer, pem: unknown) {
  if (typeof pem !== 'string' || !pem.includes('BEGIN CERTIFICATE')) throw new MalformedError('a PEM certificate chain is expected');
  if (/PRIVATE KEY/.test(pem)) throw new MalformedError('a private key must never be sent');
  try { verifyChain(pem); } catch (e) { throw new MalformedError(e instanceof UntrustedChainError ? e.message : 'unreadable certificate chain'); } // lot C2: issued by a CA, not self-made
  const leaf = new X509Certificate(pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/)![0]);
  const names = normalizeNames((leaf.subjectAltName ?? '').split(',').map((s) => s.trim()).filter((s) => s.startsWith('DNS:')).map((s) => s.slice(4)));
  const all = await allDomainNames();
  const outside = names.filter((n) => !inPerimeter(n, consumer.domains, all));
  if (outside.length) throw new OutOfPerimeterError(outside.join(', '));
  const { notAfter } = leafFacts(pem);
  if (notAfter <= new Date()) throw new MalformedError('the certificate has expired');
  const row = await saveIssued({ names, directory: `consumer:${consumer.id}`, challenge: 'DNS01', custody: 'ISOLATED', certificate: pem, privateKey: null, consumerId: consumer.id });
  return { id: row.id, names: row.names, notAfter: row.notAfter, fingerprint: row.fingerprint, custody: row.custody };
}
