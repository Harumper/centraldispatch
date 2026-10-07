// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Delegation D2 — ACME log lines for a CLIENT. ACME runs on the issuing instance (the Master
 * for an internal dispatcher), whose log mixes every client's domains. A line reaches a client
 * only if it is an ACME line that names the requested domain (or a host under it) and names no
 * domain outside the client's perimeter. Each host name in the line belongs to the LONGEST
 * known domain it falls under, so a client's `example.com` never claims another client's
 * `shop.example.com`, and vice versa.
 */
const HOST = /\*?\.?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+/gi;
const ACME = /acme|challenge|certificate|letsencrypt|legolib/i;

export function hostsIn(line: string): string[] {
  return [...line.matchAll(HOST)].map((m) => m[0].toLowerCase().replace(/^\*?\./, ''));
}

/** The known domain a host belongs to (longest suffix match), or null. */
export function ownerOf(host: string, known: string[]): string | null {
  let best: string | null = null;
  for (const d of known) {
    if ((host === d || host.endsWith(`.${d}`)) && (!best || d.length > best.length)) best = d;
  }
  return best;
}

export interface ClientAcmeFilter { domain: string; mine: string[]; known: string[] }

export function clientAcmeLines<L extends { message: string }>(lines: L[], f: ClientAcmeFilter): L[] {
  const domain = f.domain.toLowerCase();
  const mine = new Set(f.mine.map((d) => d.toLowerCase()));
  const known = [...new Set([...f.known, ...f.mine].map((d) => d.toLowerCase()))];
  return lines.filter((l) => {
    if (!ACME.test(l.message)) return false;
    const owners = hostsIn(l.message).map((h) => ownerOf(h, known)).filter((o): o is string => o !== null);
    return owners.includes(domain) && owners.every((o) => mine.has(o));
  });
}
