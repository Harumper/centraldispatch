import { Router } from 'express';
import {
  checkMkcertStatus,
  initializeMkcert,
  generateCertificate,
  getCertificateInfo,
  deleteCertificate,
  getCaRootCertificate,
  isLocalDomain,
  listCertificates
} from '../services/certificateService.js';
import { requirePermission } from '../middleware/roleAuth.js';

const router = Router();

// Get mkcert status
router.get('/status', async (req, res) => {
  try {
    const status = await checkMkcertStatus();
    res.json(status);
  } catch (error) {
    console.error('Error checking mkcert status:', error);
    res.status(500).json({ error: (error as Error).message });
  }
});

// Initialize mkcert (create CA)
router.post('/init', requirePermission('certificates:write'), async (req, res) => {
  try {
    const result = await initializeMkcert();
    res.json(result);
  } catch (error) {
    console.error('Error initializing mkcert:', error);
    res.status(500).json({ error: (error as Error).message });
  }
});

// Get CA root certificate (for client installation)
router.get('/ca-root', async (req, res) => {
  try {
    const result = await getCaRootCertificate();

    // Set headers for download
    res.setHeader('Content-Type', 'application/x-pem-file');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.send(result.certificate);
  } catch (error) {
    console.error('Error getting CA root:', error);
    res.status(500).json({ error: (error as Error).message });
  }
});

// Get CA root certificate as JSON (for display)
router.get('/ca-root/info', async (req, res) => {
  try {
    const result = await getCaRootCertificate();
    res.json({
      filename: result.filename,
      certificate: result.certificate
    });
  } catch (error) {
    console.error('Error getting CA root info:', error);
    res.status(500).json({ error: (error as Error).message });
  }
});

// List all certificates
router.get('/', async (req, res) => {
  try {
    const certs = await listCertificates();
    res.json(certs);
  } catch (error) {
    console.error('Error listing certificates:', error);
    res.status(500).json({ error: 'Failed to list certificates' });
  }
});

// Check if domain is local/suitable for mkcert
router.get('/check-local/:domainName', async (req, res) => {
  try {
    const { domainName } = req.params;
    const isLocal = isLocalDomain(domainName);
    res.json({
      domainName,
      isLocal,
      recommendation: isLocal ? 'mkcert' : 'letsencrypt'
    });
  } catch (error) {
    console.error('Error checking domain:', error);
    res.status(500).json({ error: (error as Error).message });
  }
});

// Get certificate info for a domain
router.get('/domain/:domainId', async (req, res) => {
  try {
    const { domainId } = req.params;
    const info = await getCertificateInfo(domainId);
    res.json(info);
  } catch (error) {
    console.error('Error getting certificate info:', error);
    if ((error as Error).message === 'Domain not found') {
      return res.status(404).json({ error: (error as Error).message });
    }
    res.status(500).json({ error: 'Failed to get certificate info' });
  }
});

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
 * (LETSENCRYPT, MKCERT, MANUAL) — answers the question "is the cert really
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

// Generate certificate for a domain
router.post('/domain/:domainId/generate', requirePermission('certificates:write'), async (req, res) => {
  try {
    const { domainId } = req.params;
    const userId = req.session?.user?.id;

    const result = await generateCertificate(domainId, userId);
    res.json(result);
  } catch (error) {
    console.error('Error generating certificate:', error);
    if ((error as Error).message === 'Domain not found') {
      return res.status(404).json({ error: (error as Error).message });
    }
    res.status(500).json({ error: (error as Error).message });
  }
});

// Delete certificate for a domain
router.delete('/domain/:domainId', requirePermission('certificates:delete'), async (req, res) => {
  try {
    const { domainId } = req.params;
    const userId = req.session?.user?.id;

    const result = await deleteCertificate(domainId, userId);
    res.json(result);
  } catch (error) {
    console.error('Error deleting certificate:', error);
    if ((error as Error).message === 'Domain not found' || (error as Error).message.includes('No certificate')) {
      return res.status(404).json({ error: (error as Error).message });
    }
    res.status(500).json({ error: 'Failed to delete certificate' });
  }
});

export default router;
