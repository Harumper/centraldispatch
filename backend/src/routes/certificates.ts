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
 * actual certificate Traefik is serving. Works for any cert type
 * (LETSENCRYPT, MANUAL) — answers the question "is the cert really
 * deployed and what does it look like".
 */
router.get('/domain/:domainId/live', async (req, res) => {
  try {
    const { domainId } = req.params;
    const { default: prisma } = await import('../config/database.js');
    const tls = await import('tls');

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

    const result = await new Promise<Record<string, unknown>>((resolve) => {
      const socket = tls.connect({
        host: hostname, port: 443,
        servername: hostname,
        rejectUnauthorized: false,
        timeout: 5000,
      }, () => {
        const cert = socket.getPeerCertificate(true);
        socket.end();
        if (!cert || !cert.valid_from) {
          resolve({ ok: false, error: 'No certificate presented', hostname });
          return;
        }
        const validTo = new Date(cert.valid_to);
        const validFrom = new Date(cert.valid_from);
        const daysRemaining = Math.floor((validTo.getTime() - Date.now()) / 86_400_000);
        const issuer = (cert.issuer?.O as string | undefined) || (cert.issuer?.CN as string | undefined) || 'unknown';
        const subject = (cert.subject?.CN as string | undefined) || hostname;
        const sans = (cert.subjectaltname || '').split(', ')
          .map(s => s.replace(/^DNS:/, ''))
          .filter(Boolean);
        resolve({
          ok: true, hostname, subject, issuer,
          validFrom: validFrom.toISOString(),
          validTo: validTo.toISOString(),
          daysRemaining,
          sans,
          serialNumber: cert.serialNumber,
        });
      });
      socket.on('error', (err: Error) => {
        resolve({ ok: false, hostname, error: err.message });
      });
      socket.on('timeout', () => {
        socket.destroy();
        resolve({ ok: false, hostname, error: 'TLS handshake timed out (the route may not be deployed yet)' });
      });
    });

    res.json(result);
  } catch (error) {
    console.error('Error fetching live certificate:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to read certificate' });
  }
});

export default router;
