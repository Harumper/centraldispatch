// SPDX-License-Identifier: AGPL-3.0-or-later
import { validateYamlSyntax, validateStaticConfig, validateDynamicConfig } from './validation/configValidators.js';
import { detectRouteConflicts, detectRouteIssues, validateBeforeDeployment } from './validation/routeValidators.js';

// Re-export all types for consumers
export type {
  ValidationIssue,
  ValidationResult,
  RouteConflict,
  RouteConflictResult,
  RouteIssue,
  RouteIssueResult,
  DeploymentValidationResult
} from './validation/types.js';

/**
 * Validation Service - Config validation and route conflict detection
 * Facade that delegates to specialized validators.
 */
class ValidationService {
  validateYamlSyntax = validateYamlSyntax;
  validateStaticConfig = validateStaticConfig;
  validateDynamicConfig = validateDynamicConfig;
  detectRouteConflicts = detectRouteConflicts;
  detectRouteIssues = detectRouteIssues;
  validateBeforeDeployment = validateBeforeDeployment;
}

export default new ValidationService();
