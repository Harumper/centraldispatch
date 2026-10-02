// SPDX-License-Identifier: AGPL-3.0-or-later
// This module has been split into configValidators.ts and routeValidators.ts
// See configValidators.ts for YAML/static/dynamic config validation
// See routeValidators.ts for route conflict and issue detection
export { validateYamlSyntax, validateStaticConfig, validateDynamicConfig } from './configValidators.js';
