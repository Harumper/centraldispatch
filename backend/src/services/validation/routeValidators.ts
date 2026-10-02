// SPDX-License-Identifier: AGPL-3.0-or-later
import prisma from '../../config/database.js';
import type {
  RouteConflict,
  RouteConflictResult,
  RouteIssue,
  RouteIssueResult,
  DeploymentValidationResult
} from './types.js';

/**
 * Detect route conflicts (same host + path)
 */
export async function detectRouteConflicts(traefikInstanceId: string | null = null): Promise<RouteConflictResult> {
  const conflicts: RouteConflict[] = [];

  const where: { enabled: boolean; domain?: { traefikId: string } } = { enabled: true };
  if (traefikInstanceId) {
    where.domain = { traefikId: traefikInstanceId };
  }

  const routes = await prisma.route.findMany({
    where,
    include: {
      domain: {
        select: { id: true, name: true, traefikId: true }
      }
    }
  });

  const routeMap = new Map<string, RouteConflict['routes']>();

  for (const route of routes) {
    const host = route.subdomain === '@'
      ? route.domain.name
      : `${route.subdomain}.${route.domain.name}`;

    const routePath = route.pathPrefix || '/';
    const key = `${host}:${routePath}:${route.type}`;

    if (!routeMap.has(key)) {
      routeMap.set(key, []);
    }
    routeMap.get(key)!.push({
      id: route.id,
      name: route.name,
      host,
      path: routePath,
      type: route.type,
      serviceUrl: route.serviceUrl,
      domainId: route.domain.id,
      domainName: route.domain.name,
      traefikId: route.domain.traefikId
    });
  }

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
export async function detectRouteIssues(traefikInstanceId: string | null = null): Promise<RouteIssueResult> {
  const issues: RouteIssue[] = [];

  const issueWhere: { enabled: boolean; domain?: { traefikId: string } } = { enabled: true };
  if (traefikInstanceId) {
    issueWhere.domain = { traefikId: traefikInstanceId };
  }

  const routes = await prisma.route.findMany({
    where: issueWhere,
    include: {
      domain: {
        select: { name: true, certificateType: true, traefikId: true }
      },
      service: {
        include: { backends: { include: { backend: true } } }
      }
    }
  });

  for (const route of routes) {
    if (route.tlsEnabled && route.domain.certificateType === 'NONE') {
      issues.push({
        routeId: route.id,
        routeName: route.name,
        type: 'TLS_WITHOUT_CERT',
        severity: 'WARNING',
        message: `Route has TLS enabled but domain '${route.domain.name}' has no certificate configured`
      });
    }

    if (!route.serviceUrl && !route.service) {
      issues.push({
        routeId: route.id,
        routeName: route.name,
        type: 'NO_BACKEND',
        severity: 'ERROR',
        message: 'Route has no service URL or service defined'
      });
    }

    if (route.serviceUrl && /localhost|127\.0\.0\.1/.test(route.serviceUrl)) {
      issues.push({
        routeId: route.id,
        routeName: route.name,
        type: 'LOCALHOST_BACKEND',
        severity: 'WARNING',
        message: 'Route uses localhost as backend - may not work in container environment'
      });
    }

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
export async function validateBeforeDeployment(instanceId: string): Promise<DeploymentValidationResult> {
  const results: DeploymentValidationResult = {
    valid: true,
    errors: [],
    warnings: [],
    conflicts: [],
    issues: []
  };

  const conflictResult = await detectRouteConflicts(instanceId);
  if (conflictResult.hasConflicts) {
    results.valid = false;
    results.conflicts = conflictResult.conflicts;
    results.errors.push({
      type: 'ROUTE_CONFLICTS',
      message: `${conflictResult.count} route conflict(s) detected`
    });
  }

  const issueResult = await detectRouteIssues(instanceId);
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

  if (!instance.entryPoints || instance.entryPoints.length === 0) {
    results.warnings.push({
      type: 'NO_ENTRYPOINTS',
      message: 'Instance has no entry points configured'
    });
  }

  if (!instance.domains || instance.domains.length === 0) {
    results.warnings.push({
      type: 'NO_DOMAINS',
      message: 'Instance has no domains assigned'
    });
  }

  return results;
}
