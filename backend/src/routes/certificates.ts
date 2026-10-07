// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import { scopeFor, scopeWhere, assertInScope, type Scope } from '../utils/scope.js';
import { clientAcmeLines } from '../ee/delegation/acmeLogFilter.js';
/**
 * Certificate diagnostics. Let's Encrypt is issued and renewed by Traefik (lego)
 * itself; the project keeps no private CA (mkcert was removed — split-DNS + public
 * certs is the way, see Documentation → Local DNS).
 */

const router = Router();

/**
 * Tail recent ACME-related lines from the Traefik instance backing the
 * domain. Helps debug Let's Encrypt failures (rate limit, DNS-01 timeout,
 * OVH credential errors, …) without leaving the UI.
 */
router.get('/domain/:domainId/acme-logs', async (req, res) => {
  try {
    const { domainId } = req.params;
    const { default: prisma } = await import('../config/database.js');
    const { getContainerLogs } = await import('../services/traefik/logsService.js');
    const scope = await scopeFor(req);
    await assertInScope(scope, 'domain', domainId); // out of scope = the same 404 as a missing domain
    if (scope) return res.json(await clientAcmeLogs(domainId, scope));

    const domain = await prisma.domain.findUnique({
      where: { id: domainId },
      select: { name: true, traefikId: true },
    });
    if (!domain) return res.status(404).json({ error: 'Domain not found' });
    if (!domain.traefikId) return res.json({ instanceId: null, lines: [] });

    let lines: Array<{ type: string; message: string }> = [];
    try {
      lines = await getContainerLogs(domain.traefikId, { tail: 500 });
    } catch (err) {
      return res.json({
        instanceId: domain.traefikId,
        lines: [],
        error: (err as Error).message,
      });
    }

    const needle = domain.name.toLowerCase();
    const acmeKeywords = /acme|challenge|certificate|letsencrypt|legolib/i;
    const filtered = lines
      .filter(l => {
        const m = l.message.toLowerCase();
        return acmeKeywords.test(l.message) || m.includes(needle);
      })
      .slice(-40);

    res.json({ instanceId: domain.traefikId, domain: domain.name, lines: filtered });
  } catch (error) {
    if ((error as { status?: number }).status === 404) return res.status(404).json({ error: 'Domain not found' });
    console.error('Error fetching ACME logs:', error);
    res.status(500).json({ error: (error as Error).message });
  }
});

/**
 * Delegation D2 — a CLIENT's ACME lines. ACME runs on the issuing instance (the Master for an
 * internal dispatcher), whose log mixes every client's domains: only lines strictly about the
 * requested domain, naming no domain outside the client's perimeter, come back (acmeLogFilter).
 */
async function clientAcmeLogs(domainId: string, scope: Scope) {
  const { default: prisma } = await import('../config/database.js');
  const { getContainerLogs } = await import('../services/traefik/logsService.js');
  const domain = await prisma.domain.findUnique({ where: { id: domainId }, select: { name: true, traefikId: true, traefik: { select: { role: true, parentId: true } } } });
  if (!domain?.traefikId) return { instanceId: null, lines: [] };
  const issuer = domain.traefik?.role === 'DISPATCHER' && domain.traefik.parentId ? domain.traefik.parentId : domain.traefikId;
  let lines: Array<{ type: string; message: string }>;
  try {
    lines = await getContainerLogs(issuer, { tail: 500 });
  } catch {
    return { instanceId: domain.traefikId, domain: domain.name, lines: [], error: 'ACME logs are unavailable right now' }; // no Master detail
  }
  const [mine, known] = await Promise.all([
    prisma.domain.findMany({ where: scopeWhere.domain(scope), select: { name: true } }),
    prisma.domain.findMany({ select: { name: true } }),
  ]);
  const filtered = clientAcmeLines(lines, { domain: domain.name, mine: mine.map((d) => d.name), known: known.map((d) => d.name) });
  return { instanceId: domain.traefikId, domain: domain.name, lines: filtered.slice(-40) };
}

/**
 * Live TLS handshake against the domain's first active route to retrieve the
 * actual certificate Traefik is serving — answers the question "is the cert really
 * deployed and what does it look like".
 */
router.get('/domain/:domainId/live', async (req, res) => {
  try {
    const { domainId } = req.params;
    const { default: prisma } = await import('../config/database.js');
    const { probeCertificate } = await import('../services/certificates/tlsProbe.js');
    await assertInScope(await scopeFor(req), 'domain', domainId); // out of scope = the same 404 as a missing domain

    const domain = await prisma.domain.findUnique({
      where: { id: domainId },
      include: { routes: { where: { enabled: true }, take: 1 } },
    });
    if (!domain) return res.status(404).json({ error: 'Domain not found' });

    // Build a hostname Traefik should answer on. Apex if no route, else the
    // first enabled route's full hostname.
    const route = domain.routes[0];
    const hostname = route
      ? (route.subdomain === '@' ? domain.name : `${route.subdomain}.${domain.name}`)
      : domain.name;

    // Lot 4: same probe as the scheduled certificate sweep.
    const result = await probeCertificate(hostname);
    res.json(result);
  } catch (error) {
    if ((error as { status?: number }).status === 404) return res.status(404).json({ error: 'Domain not found' });
    console.error('Error fetching live certificate:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to read certificate' });
  }
});

export default router;
