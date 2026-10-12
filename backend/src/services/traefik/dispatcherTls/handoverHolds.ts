// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C2 — does a terminator HOLD the certificate of a domain (every name it must serve, valid for
 * at least a day)? Read from what it actually serves from, never from the network:
 *  - CD's certificates (CENTRAL Dispatcher, Master in files mode): the store;
 *  - a Traefik's own ACME (ISOLATED Dispatcher, Master in TRAEFIK_ACME): its acme*.json files.
 */
import path from 'node:path';
import fs from 'node:fs/promises';
import { X509Certificate } from 'node:crypto';
import { CONFIG_BASE_PATH } from '../dockerClient.js';
import { covers, servedRows } from '../../certSocle/master/certFiles.js';
import { perHostTargets } from '../acmeModes.js';

export interface HandoverDomain { name: string; certMode: string; dispatcherCustody: string; routes?: Array<{ subdomain?: string | null; enabled?: boolean }> | null }

const MARGIN_MS = 86_400_000;

/** The names a terminator must serve for the domain: apex + wildcard, or each per-host name. */
export function namesNeeded(d: HandoverDomain): string[] {
  if (d.certMode === 'HTTP_PER_HOST') return perHostTargets({ name: d.name, routes: (d.routes ?? []).filter((r) => r.enabled !== false) }).hosts;
  return [d.name, `*.${d.name}`];
}

type AcmeJson = Record<string, { Certificates?: Array<{ certificate?: string }> | null }>;

/** The certificates (names, expiry) of every acme*.json in `<instance>/letsencrypt`. */
export async function acmeCertificates(containerName: string): Promise<Array<{ names: string[]; notAfter: Date }>> {
  const dir = path.join(CONFIG_BASE_PATH, containerName, 'letsencrypt');
  const out: Array<{ names: string[]; notAfter: Date }> = [];
  for (const f of (await fs.readdir(dir).catch(() => [] as string[])).filter((x) => /^acme.*\.json$/.test(x))) {
    let doc: AcmeJson;
    try { doc = JSON.parse((await fs.readFile(path.join(dir, f), 'utf8').catch(() => '')) || '{}') as AcmeJson; }
    catch { continue; } // Traefik creates it EMPTY at start (and rewrites it): nothing held yet — seen on the dev bench
    for (const section of Object.values(doc ?? {})) {
      for (const c of section?.Certificates ?? []) {
        try {
          const x = new X509Certificate(Buffer.from(c.certificate ?? '', 'base64').toString('utf8'));
          out.push({ names: (x.subjectAltName ?? '').split(',').map((s) => s.trim()).filter((s) => s.startsWith('DNS:')).map((s) => s.slice(4).toLowerCase()), notAfter: new Date(x.validTo) });
        } catch { /* an unreadable entry holds nothing */ }
      }
    }
  }
  return out;
}

const allCovered = (needed: string[], certs: Array<{ names: string[]; notAfter: Date }>, now: Date) =>
  needed.every((n) => certs.some((c) => c.notAfter.getTime() > now.getTime() + MARGIN_MS && covers(c.names, n.toLowerCase())));

/** Does the Dispatcher hold the domain's certificate (CENTRAL: CD's store; ISOLATED: its own ACME)? */
export async function dispatcherHolds(d: HandoverDomain, dispatcher: { containerName: string }, now: Date = new Date()): Promise<boolean> {
  const certs = d.dispatcherCustody === 'CENTRAL' ? await servedRows(now) : await acmeCertificates(dispatcher.containerName);
  return allCovered(namesNeeded(d), certs, now);
}

/** Does the Master hold the domain's certificate (files mode: CD's store; otherwise: its own ACME)? */
export async function masterHolds(d: HandoverDomain, master: { containerName: string }, filesMode: boolean, now: Date = new Date()): Promise<boolean> {
  const certs = filesMode ? await servedRows(now) : await acmeCertificates(master.containerName);
  return allCovered(namesNeeded(d), certs, now);
}
