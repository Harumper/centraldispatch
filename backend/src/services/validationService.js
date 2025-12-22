import yaml from 'js-yaml';
import prisma from '../config/database.js';

/**
 * Validation Service - Config validation and route conflict detection
 */
class ValidationService {
  /**
   * Validate Traefik YAML configuration syntax
   */
  validateYamlSyntax(configString) {
    const errors = [];

    try {
      yaml.load(configString);
    } catch (error) {
      errors.push({
        type: 'YAML_SYNTAX',
        message: error.message,
        line: error.mark?.line,
        column: error.mark?.column
      });
    }

    return { valid: errors.length === 0, errors };
  }

  /**
   * Validate Traefik static config structure
   */
  validateStaticConfig(config) {
    const errors = [];
    const warnings = [];

    // Check required fields
    if (!config.entryPoints || Object.keys(config.entryPoints).length === 0) {
      errors.push({
        type: 'MISSING_ENTRYPOINTS',
        message: 'No entry points defined'
      });
    }

    // Check providers
    if (!config.providers) {
      warnings.push({
        type: 'NO_PROVIDERS',
        message: 'No providers configured (file, docker, etc.)'
      });
    }

    // Check for common issues
    if (config.api?.insecure === true) {
      warnings.push({
        type: 'INSECURE_API',
        message: 'API is running in insecure mode'
      });
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  /**
   * Validate Traefik dynamic config structure
   */
  validateDynamicConfig(config) {
    const errors = [];
    const warnings = [];

    const http = config.http || {};
    const routers = http.routers || {};
    const services = http.services || {};

    // Check routers reference valid services
    for (const [routerName, router] of Object.entries(routers)) {
      if (router.service && !services[router.service]) {
        errors.push({
          type: 'INVALID_SERVICE_REFERENCE',
          message: `Router '${routerName}' references non-existent service '${router.service}'`
        });
      }

      // Check for missing rules
      if (!router.rule) {
        errors.push({
          type: 'MISSING_RULE',
          message: `Router '${routerName}' has no routing rule`
        });
      }

      // Validate rule syntax (basic check)
      if (router.rule) {
        const validRuleParts = ['Host', 'PathPrefix', 'Path', 'Headers', 'Method', 'Query', 'ClientIP'];
        const hasValidPart = validRuleParts.some(part => router.rule.includes(part + '('));
        if (!hasValidPart) {
          warnings.push({
            type: 'SUSPICIOUS_RULE',
            message: `Router '${routerName}' has unusual rule syntax: ${router.rule.substring(0, 50)}...`
          });
        }
      }
    }

    // Check for empty services
    for (const [serviceName, service] of Object.entries(services)) {
      const lb = service.loadBalancer;
      if (!lb || !lb.servers || lb.servers.length === 0) {
        warnings.push({
          type: 'EMPTY_SERVICE',
          message: `Service '${serviceName}' has no backend servers`
        });
      }
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  /**
   * Detect route conflicts (same host + path)
   */
  async detectRouteConflicts(traefikInstanceId = null) {
    const conflicts = [];

    // Build query
    const where = { enabled: true };
    if (traefikInstanceId) {
      where.domain = { traefikId: traefikInstanceId };
    }

    // Get all enabled routes with their domains
    const routes = await prisma.route.findMany({
      where,
      include: {
        domain: {
          select: { id: true, name: true, traefikId: true }
        }
      }
    });

    // Build full host for each route
    const routeMap = new Map();

    for (const route of routes) {
      const host = route.subdomain === '@'
        ? route.domain.name
        : `${route.subdomain}.${route.domain.name}`;

      const path = route.pathPrefix || '/';
      const key = `${host}:${path}:${route.type}`;

      if (!routeMap.has(key)) {
        routeMap.set(key, []);
      }
      routeMap.get(key).push({
        id: route.id,
        name: route.name,
        host,
        path,
        type: route.type,
        serviceUrl: route.serviceUrl,
        domainId: route.domain.id,
        domainName: route.domain.name,
        traefikId: route.domain.traefikId
      });
    }

    // Find conflicts (more than one route with same key)
    for (const [key, routeList] of routeMap.entries()) {
      if (routeList.length > 1) {
        conflicts.push({
          key,
          host: routeList[0].host,
          path: routeList[0].path,
          type: routeList[0].type,
          routes: routeList,
          severity: 'ERROR',
          message: `${routeList.length} routes match the same host/path combination`
        });
      }
    }

    return {
      hasConflicts: conflicts.length > 0,
      count: conflicts.length,
      conflicts
    };
  }

  /**
   * Detect potential issues across all routes
   */
  async detectRouteIssues(traefikInstanceId = null) {
    const issues = [];

    const where = { enabled: true };
    if (traefikInstanceId) {
      where.domain = { traefikId: traefikInstanceId };
    }

    const routes = await prisma.route.findMany({
      where,
      include: {
        domain: {
          select: { name: true, certificateType: true, traefikId: true }
        },
        service: {
          include: { backends: true }
        }
      }
    });

    for (const route of routes) {
      // Check for TLS on non-HTTPS domains
      if (route.tlsEnabled && route.domain.certificateType === 'NONE') {
        issues.push({
          routeId: route.id,
          routeName: route.name,
          type: 'TLS_WITHOUT_CERT',
          severity: 'WARNING',
          message: `Route has TLS enabled but domain '${route.domain.name}' has no certificate configured`
        });
      }

      // Check for empty service URL
      if (!route.serviceUrl && !route.service) {
        issues.push({
          routeId: route.id,
          routeName: route.name,
          type: 'NO_BACKEND',
          severity: 'ERROR',
          message: 'Route has no service URL or service defined'
        });
      }

      // Check for localhost in production
      if (route.serviceUrl && /localhost|127\.0\.0\.1/.test(route.serviceUrl)) {
        issues.push({
          routeId: route.id,
          routeName: route.name,
          type: 'LOCALHOST_BACKEND',
          severity: 'WARNING',
          message: 'Route uses localhost as backend - may not work in container environment'
        });
      }

      // Check for non-standard ports without explicit port in URL
      if (route.serviceUrl) {
        try {
          const url = new URL(route.serviceUrl);
          if (!url.port && url.protocol === 'http:') {
            // HTTP without port - might be intentional (port 80) or missing
          }
        } catch {
          issues.push({
            routeId: route.id,
            routeName: route.name,
            type: 'INVALID_URL',
            severity: 'ERROR',
            message: `Invalid service URL: ${route.serviceUrl}`
          });
        }
      }

      // Check service with no backends
      if (route.service && (!route.service.backends || route.service.backends.length === 0)) {
        issues.push({
          routeId: route.id,
          routeName: route.name,
          type: 'SERVICE_NO_BACKENDS',
          severity: 'WARNING',
          message: `Service '${route.service.name}' has no backend servers configured`
        });
      }
    }

    return {
      hasIssues: issues.length > 0,
      count: issues.length,
      errors: issues.filter(i => i.severity === 'ERROR'),
      warnings: issues.filter(i => i.severity === 'WARNING'),
      issues
    };
  }

  /**
   * Full pre-deployment validation
   */
  async validateBeforeDeployment(instanceId) {
    const results = {
      valid: true,
      errors: [],
      warnings: [],
      conflicts: [],
      issues: []
    };

    // 1. Check route conflicts
    const conflictResult = await this.detectRouteConflicts(instanceId);
    if (conflictResult.hasConflicts) {
      results.valid = false;
      results.conflicts = conflictResult.conflicts;
      results.errors.push({
        type: 'ROUTE_CONFLICTS',
        message: `${conflictResult.count} route conflict(s) detected`
      });
    }

    // 2. Check route issues
    const issueResult = await this.detectRouteIssues(instanceId);
    results.issues = issueResult.issues;

    if (issueResult.errors.length > 0) {
      results.valid = false;
      results.errors.push({
        type: 'ROUTE_ERRORS',
        message: `${issueResult.errors.length} route error(s) detected`
      });
    }

    if (issueResult.warnings.length > 0) {
      results.warnings.push({
        type: 'ROUTE_WARNINGS',
        message: `${issueResult.warnings.length} route warning(s) detected`
      });
    }

    // 3. Check instance exists and has valid config
    const instance = await prisma.traefikInstance.findUnique({
      where: { id: instanceId },
      include: {
        domains: { select: { id: true } },
        entryPoints: true
      }
    });

    if (!instance) {
      results.valid = false;
      results.errors.push({
        type: 'INSTANCE_NOT_FOUND',
        message: 'Traefik instance not found'
      });
      return results;
    }

    // Check for entry points
    if (!instance.entryPoints || instance.entryPoints.length === 0) {
      results.warnings.push({
        type: 'NO_ENTRYPOINTS',
        message: 'Instance has no entry points configured'
      });
    }

    // Check for domains
    if (!instance.domains || instance.domains.length === 0) {
      results.warnings.push({
        type: 'NO_DOMAINS',
        message: 'Instance has no domains assigned'
      });
    }

    return results;
  }
}

export default new ValidationService();
