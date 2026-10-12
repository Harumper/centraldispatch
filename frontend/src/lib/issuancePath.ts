// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-3b — the issuance path of a selected domain under the certificate layer, PURE part:
 *   who issues → how (DNS-01 / HTTP-01) → the node where TLS ends now (the lock).
 *  - central (CD holds the key): cd-certs issues, the key is materialized at the terminating node;
 *  - an isolated Dispatcher: it issues itself — through cd-certs' DNS-01 brokerage, or alone over
 *    HTTP-01 —, the line from cd-certs carries NO key (brokerage and the public certificate only);
 *  - the Master on Traefik's own ACME: Traefik issues, cd-certs is not on the path.
 */
import { certLayerMark, type DomainCertFields } from './certLayer';

export type Challenge = 'DNS01' | 'HTTP01';
export type PathKind = 'central' | 'isolated' | 'traefikAcme';

export interface IssuanceDomain extends DomainCertFields { id: string; traefikId?: string | null; certMode?: string | null }
export interface InstanceLike { id: string; parentId?: string | null }

export interface IssuancePath {
  kind: PathKind;
  challenge: Challenge;
  /** Canvas node id of the node where TLS ends (`traefik-<id>`), or null when it is not on the canvas. */
  terminatingNodeId: string | null;
  /** Whether cd-certs draws a line to it (not on Traefik's own ACME). */
  fromCertManager: boolean;
}

/** The issuance path, or null when the domain serves no Let's Encrypt certificate. */
export function issuancePath(d: IssuanceDomain, instances: InstanceLike[], o: { masterTlsSource: string | null; challenge?: Challenge | null }): IssuancePath | null {
  const mark = certLayerMark(d, o.masterTlsSource);
  if (!mark) return null;
  const challenge: Challenge = o.challenge ?? (d.certMode === 'HTTP_PER_HOST' ? 'HTTP01' : 'DNS01');
  const own = instances.find((i) => i.id === d.traefikId);
  const terminating = mark.terminates === 'DISPATCHER' ? own : (own?.parentId ? instances.find((i) => i.id === own.parentId) : own);
  const kind: PathKind = mark.central ? 'central' : mark.holder === 'DISPATCHER' ? 'isolated' : 'traefikAcme';
  return { kind, challenge, terminatingNodeId: terminating ? `traefik-${terminating.id}` : null, fromCertManager: kind !== 'traefikAcme' };
}
