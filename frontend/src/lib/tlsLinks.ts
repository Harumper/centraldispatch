// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS — where a domain's TLS lives: its view in the TLS home, and its Transit tab (the paths from the Internet
 * to the backends, `#transit-tls` brought into view). Every link that used to open the domain's Certificate tab
 * points here now, by intent: an action / a state → the domain's TLS view; a path → its Transit.
 */
export const tlsDomainPath = (domainId: string) => `/certificates/domain/${domainId}`;
export const tlsTransitPath = (domainId: string) => `/certificates/domain/${domainId}?tab=transit#transit-tls`;
/** Lot IA-0b — the domain's Termination tab (where termination and custody are changed). */
export const tlsTerminationPath = (domainId: string) => `/certificates/domain/${domainId}?tab=termination`;
/** Lot IA-0b — the domain's Certificates tab with its ACME logs UNFOLDED (`#acme-logs`). */
export const ACME_LOGS_HASH = '#acme-logs';
export const tlsAcmeLogsPath = (domainId: string) => `/certificates/domain/${domainId}?tab=certificates${ACME_LOGS_HASH}`;
