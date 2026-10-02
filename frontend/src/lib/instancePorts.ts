// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EntryPoint } from '../types/models';

/** The subset of an instance the port display needs. */
export interface InstancePortsInput {
  parentId?: string | null;
  httpPort: number;
  httpsPort: number;
  entryPoints?: EntryPoint[] | null;
}

export interface PortLine {
  /** 'HTTP' | 'HTTPS' */
  kind: 'HTTP' | 'HTTPS';
  port: number;
  /** Real entrypoint name when the line comes from an entrypoint row (web, websecure, …). */
  name?: string;
}

/**
 * Ports an instance really listens on, for display.
 *
 * Source of truth: the instance's entrypoint rows (HTTP / HTTPS routing modes).
 * Without rows, mirror the static generator's fallback (staticConfigGenerator
 * `isInternalDispatcher`): every instance gets `web` on httpPort, but `websecure`
 * on httpsPort exists only on a parentless instance (Master or standalone
 * dispatcher) — an internal dispatcher serves plain HTTP, TLS terminates at the
 * Master. The legacy httpsPort column defaults to 443 for everyone and must not
 * be shown blindly.
 */
export function instancePortLines(i: InstancePortsInput): PortLine[] {
  const rows = (i.entryPoints ?? []).filter((ep) => ep.routingMode === 'HTTP' || ep.routingMode === 'HTTPS');
  if (rows.length > 0) {
    return rows
      .slice()
      .sort((a, b) => a.port - b.port)
      .map((ep) => ({ kind: ep.routingMode as 'HTTP' | 'HTTPS', port: ep.port, name: ep.name }));
  }
  const lines: PortLine[] = [{ kind: 'HTTP', port: i.httpPort }];
  if (!i.parentId) lines.push({ kind: 'HTTPS', port: i.httpsPort });
  return lines;
}

/** Compact "80/443" form for table cells. */
export function instancePortsSummary(i: InstancePortsInput): string {
  return instancePortLines(i).map((l) => String(l.port)).join('/');
}
