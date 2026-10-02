// SPDX-License-Identifier: AGPL-3.0-or-later
/** Default local suffixes (backend DEFAULT_LOCAL_SUFFIXES); the live list is AppSettings.dnsLocalSuffixes (S6). Such a name is forced to provider LOCAL on creation, has no ACME challenge and cannot get a public certificate. */
export const LOCAL_SUFFIXES = ['.local', '.lan', '.home', '.internal', '.test', '.localhost'];
export const isLocalDomainName = (name: string, suffixes: readonly string[] = LOCAL_SUFFIXES): boolean =>
  (suffixes.length > 0 ? suffixes : LOCAL_SUFFIXES).some((s) => name.trim().toLowerCase().endsWith(s.toLowerCase()));
/** Same regex as backend routes/domains/domains.ts (name validation). */
export const DOMAIN_NAME_RE = /^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+$/;
