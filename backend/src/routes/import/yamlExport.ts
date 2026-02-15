import { Router } from 'express';
import yaml from 'js-yaml';
import prisma from '../../config/database.js';

const router = Router();

/**
 * Export current configuration to YAML
 */
router.get('/yaml/export', async (req, res) => {
  try {
    const { traefikId } = req.query;

    const where = {};
    if (traefikId) {
      where.traefikId = traefikId;
    }

    const domains = await prisma.domain.findMany({
      where,
      include: {
        routes: {
          include: {
            service: true
          }
        }
      }
    });

    const config = {};

    for (const domain of domains) {
      for (const route of domain.routes) {
        const fullDomain = route.subdomain === '@' 
          ? domain.name 
          : `${route.subdomain}.${domain.name}`;

        const key = route.name || route.serviceName || fullDomain.replace(/\./g, '_');

        config[key] = {
          domain: fullDomain,
          target: route.serviceUrl
        };

        // Add insecure option if service is HTTPS
        if (route.service?.protocol === 'https') {
          config[key].option = 'insecureTransport';
        }
      }
    }

    const yamlOutput = yaml.dump(config, { 
      indent: 2,
      lineWidth: -1,
      noRefs: true
    });

    res.type('text/yaml').send(yamlOutput);
  } catch (error) {
    console.error('Export error:', error);
    res.status(500).json({ error: 'Export failed: ' + error.message });
  }
});

export default router;
