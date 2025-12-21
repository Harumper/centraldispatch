import { Router } from 'express';
import yaml from 'js-yaml';
import prisma from '../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';
import dnsService from '../services/dnsService.js';
import certificateService from '../services/certificateService.js';

const router = Router();

/**
 * Parse domain from full hostname
 * e.g., "dev-admin.app-demo.lan" -> { subdomain: "dev-admin", domain: "app-demo.lan" }
 */
function parseDomainParts(hostname) {
  const parts = hostname.split('.');
  if (parts.length < 2) {
    return { subdomain: '@', domain: hostname };
  }
  
  // Check for known TLDs (2-part: .com, .fr, .lan, .local, etc.)
  // or 3-part like .co.uk
  const lastTwo = parts.slice(-2).join('.');
  const lastThree = parts.slice(-3).join('.');
  
  // Common 2-level TLDs
  const twoLevelTlds = ['co.uk', 'com.au', 'co.nz', 'org.uk'];
  
  if (twoLevelTlds.includes(lastTwo) && parts.length > 3) {
    return {
      subdomain: parts.slice(0, -3).join('.') || '@',
      domain: lastThree
    };
  }
  
  if (parts.length === 2) {
    return { subdomain: '@', domain: hostname };
  }
  
  return {
    subdomain: parts.slice(0, -2).join('.'),
    domain: lastTwo
  };
}

/**
 * Parse target URL to extract host, port, protocol
 */
function parseTarget(target) {
  try {
    const url = new URL(target);
    return {
      protocol: url.protocol.replace(':', ''),
      host: url.hostname,
      port: parseInt(url.port) || (url.protocol === 'https:' ? 443 : 80)
    };
  } catch {
    // Fallback parsing for malformed URLs
    const match = target.match(/^(https?):\/\/([^:\/]+):?(\d+)?/);
    if (match) {
      return {
        protocol: match[1],
        host: match[2],
        port: parseInt(match[3]) || (match[1] === 'https' ? 443 : 80)
      };
    }
    return null;
  }
}

/**
 * Import routes from YAML configuration
 */
router.post('/yaml', async (req, res) => {
  try {
    const { config, traefikId, dryRun = false } = req.body;
    
    if (!config) {
      return res.status(400).json({ error: 'Config YAML is required' });
    }

    // Parse YAML
    let parsed;
    try {
      parsed = yaml.load(config);
    } catch (e) {
      return res.status(400).json({ error: 'Invalid YAML: ' + e.message });
    }

    if (!parsed || typeof parsed !== 'object') {
      return res.status(400).json({ error: 'YAML must be an object with route definitions' });
    }

    const results = {
      domains: [],
      services: [],
      routes: [],
      errors: [],
      skipped: []
    };

    // Group entries by domain
    const domainGroups = {};

    for (const [name, entry] of Object.entries(parsed)) {
      if (!entry.domain || !entry.target) {
        results.errors.push({ name, error: 'Missing domain or target' });
        continue;
      }

      const { subdomain, domain } = parseDomainParts(entry.domain);
      const targetInfo = parseTarget(entry.target);

      if (!targetInfo) {
        results.errors.push({ name, error: 'Invalid target URL' });
        continue;
      }

      if (!domainGroups[domain]) {
        domainGroups[domain] = [];
      }

      domainGroups[domain].push({
        name,
        fullDomain: entry.domain,
        subdomain,
        target: entry.target,
        targetInfo,
        option: entry.option,
        insecure: entry.option === 'insecureTransport',
        websocket: entry.websockets === true || entry.websocket === true
      });
    }

    // Process each domain group
    for (const [domainName, entries] of Object.entries(domainGroups)) {
      const isLocal = dnsService.isLocalDomain(domainName);

      // Check if domain exists
      let domain = await prisma.domain.findUnique({
        where: { name: domainName }
      });

      if (!domain) {
        if (dryRun) {
          // Dry run - show what would be created
          results.domains.push({
            name: domainName,
            isLocal,
            provider: isLocal ? 'LOCAL' : 'MANUAL',
            certificateType: isLocal ? 'MKCERT' : 'LETSENCRYPT',
            wouldCreate: true,
            dryRun: true
          });
        } else {
          // Create domain
          const provider = isLocal ? 'LOCAL' : 'MANUAL';
          const certType = isLocal ? 'MKCERT' : 'LETSENCRYPT';

          domain = await prisma.domain.create({
            data: {
              name: domainName,
              description: 'Imported from YAML',
              provider,
              certificateType: certType,
              traefikId: traefikId || null
            }
          });

          // Setup local DNS and certificate if local domain
          if (isLocal) {
            try {
              await dnsService.setupLocalDomain(domainName);
              await certificateService.generateCertificate(domain.id);
            } catch (e) {
              console.error('Error setting up local domain:', e);
            }
          }

          results.domains.push({
            name: domainName,
            id: domain.id,
            isLocal,
            created: true
          });
        }
      } else {
        results.domains.push({
          name: domainName,
          id: domain.id,
          isLocal,
          created: false,
          existing: true
        });
      }

      // Process routes for this domain
      for (const entry of entries) {
        // Check/create service
        const serviceKey = `${entry.targetInfo.host}:${entry.targetInfo.port}`;
        let service = await prisma.service.findFirst({
          where: {
            host: entry.targetInfo.host,
            port: entry.targetInfo.port
          }
        });

        if (!service && !dryRun) {
          service = await prisma.service.create({
            data: {
              name: entry.name,
              description: `Backend for ${entry.fullDomain}`,
              host: entry.targetInfo.host,
              port: entry.targetInfo.port,
              protocol: entry.targetInfo.protocol,
              type: entry.targetInfo.protocol.toUpperCase()
            }
          });

          results.services.push({
            name: entry.name,
            id: service.id,
            host: entry.targetInfo.host,
            port: entry.targetInfo.port,
            created: true
          });
        } else if (service) {
          results.services.push({
            name: entry.name,
            id: service?.id,
            host: entry.targetInfo.host,
            port: entry.targetInfo.port,
            created: false,
            existing: true
          });
        }

        // Check if route already exists
        const existingRoute = domain ? await prisma.route.findFirst({
          where: {
            domainId: domain.id,
            subdomain: entry.subdomain || '@'
          }
        }) : null;

        if (existingRoute) {
          results.skipped.push({
            name: entry.name,
            domain: entry.fullDomain,
            reason: 'Route already exists'
          });
          continue;
        }

        if (!dryRun && domain) {
          // Create route
          // Note: TLS is enabled for ALL domains:
          // - Public domains use certResolver (Let's Encrypt)
          // - Local domains use file-based mkcert certificates (no certResolver)
          const routeData = {
            name: entry.name,
            domainId: domain.id,
            serviceId: service?.id,
            subdomain: entry.subdomain || '@',
            serviceUrl: entry.target,
            serviceName: entry.name,
            tlsEnabled: true, // TLS enabled for both local (mkcert) and public (Let's Encrypt)
            websocket: entry.websocket || false
          };

          // Only set certResolver for public domains (local domains use file-based mkcert certs)
          if (!isLocal) {
            routeData.certResolver = 'letsencrypt';
          }

          const route = await prisma.route.create({
            data: routeData
          });

          results.routes.push({
            name: entry.name,
            id: route.id,
            domain: entry.fullDomain,
            target: entry.target,
            created: true
          });
        } else if (dryRun) {
          results.routes.push({
            name: entry.name,
            domain: entry.fullDomain,
            target: entry.target,
            dryRun: true
          });
        }
      }
    }

    // Audit log
    if (!dryRun) {
      await logAudit({
        action: AuditAction.CREATE,
        category: AuditCategory.SYSTEM,
        resourceType: 'Import',
        resourceId: 'yaml-import',
        resourceName: 'YAML Import',
        newState: {
          domainsCreated: results.domains.filter(d => d.created).length,
          servicesCreated: results.services.filter(s => s.created).length,
          routesCreated: results.routes.filter(r => r.created).length
        },
        userId: req.session?.user?.id
      });
    }

    res.json({
      success: true,
      dryRun,
      summary: {
        domainsCreated: results.domains.filter(d => d.created).length,
        domainsExisting: results.domains.filter(d => d.existing).length,
        servicesCreated: results.services.filter(s => s.created).length,
        servicesExisting: results.services.filter(s => s.existing).length,
        routesCreated: results.routes.filter(r => r.created).length,
        skipped: results.skipped.length,
        errors: results.errors.length
      },
      details: results
    });

  } catch (error) {
    console.error('Import error:', error);
    res.status(500).json({ error: 'Import failed: ' + error.message });
  }
});

/**
 * Preview import without making changes
 */
router.post('/yaml/preview', async (req, res) => {
  req.body.dryRun = true;
  // Forward to main import endpoint
  const originalJson = res.json.bind(res);
  res.json = (data) => originalJson({ ...data, preview: true });
  
  return router.handle(req, res, () => {});
});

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
