// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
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
    console.error('Error fetching ACME logs:', error);
    res.status(500).json({ error: (error as Error).message });
  }
});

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
    const { scopeFor, assertInScope } = await import('../utils/scope.js');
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
