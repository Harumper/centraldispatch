// SPDX-License-Identifier: AGPL-3.0-or-later
export interface ValidationIssue {
  type: string;
  message: string;
  line?: number;
  column?: number;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings?: ValidationIssue[];
}

export interface RouteConflict {
  key: string;
  host: string;
  path: string;
  type: string;
  routes: Array<{
    id: string;
    name: string;
    host: string;
    path: string;
    type: string;
    serviceUrl: string;
    domainId: string;
    domainName: string;
    traefikId: string | null;
  }>;
  severity: string;
  message: string;
}

export interface RouteConflictResult {
  hasConflicts: boolean;
  count: number;
  conflicts: RouteConflict[];
}

export interface RouteIssue {
  routeId: string;
  routeName: string;
  type: string;
  severity: string;
  message: string;
}

export interface RouteIssueResult {
  hasIssues: boolean;
  count: number;
  errors: RouteIssue[];
  warnings: RouteIssue[];
  issues: RouteIssue[];
}

export interface DeploymentValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  conflicts: RouteConflict[];
  issues: RouteIssue[];
}
