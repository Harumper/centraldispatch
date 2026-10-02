// SPDX-License-Identifier: AGPL-3.0-or-later
import yaml from 'js-yaml';
import type { ValidationResult, ValidationIssue } from './types.js';

interface TraefikConfigInput {
  entryPoints?: Record<string, unknown>;
  providers?: Record<string, unknown>;
  api?: { dashboard?: boolean; insecure?: boolean };
  [key: string]: unknown;
}

interface DynamicRouterEntry {
  rule?: string;
  service?: string;
  [key: string]: unknown;
}

interface DynamicServiceEntry {
  loadBalancer?: {
    servers?: Array<{ url: string }>;
  };
  [key: string]: unknown;
}

/**
 * Validate Traefik YAML configuration syntax
 */
export function validateYamlSyntax(configString: string): ValidationResult {
  const errors: ValidationIssue[] = [];

  try {
    yaml.load(configString);
  } catch (error: unknown) {
    const yamlError = error as { message: string; mark?: { line: number; column: number } };
    errors.push({
      type: 'YAML_SYNTAX',
      message: yamlError.message,
      line: yamlError.mark?.line,
      column: yamlError.mark?.column
    });
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validate Traefik static config structure
 */
export function validateStaticConfig(config: TraefikConfigInput): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  if (!config.entryPoints || Object.keys(config.entryPoints).length === 0) {
    errors.push({
      type: 'MISSING_ENTRYPOINTS',
      message: 'No entry points defined'
    });
  }

  if (!config.providers) {
    warnings.push({
      type: 'NO_PROVIDERS',
      message: 'No providers configured (file, docker, etc.)'
    });
  }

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
export function validateDynamicConfig(config: { http?: { routers?: Record<string, DynamicRouterEntry>; services?: Record<string, DynamicServiceEntry> }; [key: string]: unknown }): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  const http = config.http || {};
  const routers: Record<string, DynamicRouterEntry> = http.routers || {};
  const services: Record<string, DynamicServiceEntry> = http.services || {};

  for (const [routerName, router] of Object.entries(routers)) {
    if (router.service && !services[router.service]) {
      errors.push({
        type: 'INVALID_SERVICE_REFERENCE',
        message: `Router '${routerName}' references non-existent service '${router.service}'`
      });
    }

    if (!router.rule) {
      errors.push({
        type: 'MISSING_RULE',
        message: `Router '${routerName}' has no routing rule`
      });
    }

    if (router.rule) {
      const validRuleParts = ['Host', 'PathPrefix', 'Path', 'Headers', 'Method', 'Query', 'ClientIP'];
      const hasValidPart = validRuleParts.some(part => router.rule!.includes(part + '('));
      if (!hasValidPart) {
        warnings.push({
          type: 'SUSPICIOUS_RULE',
          message: `Router '${routerName}' has unusual rule syntax: ${router.rule.substring(0, 50)}...`
        });
      }
    }
  }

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
