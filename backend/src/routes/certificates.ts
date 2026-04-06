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
