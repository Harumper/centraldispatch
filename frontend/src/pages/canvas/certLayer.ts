// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-3a — the canvas' certificate layer: a toggle (remembered per browser) and what the domain
 * blocks need to draw it — the Master's TLS source (the cert-manager's health) and the domains whose
 * renewal is failing (the certificate inventory, lot UI-1). Read from the database through the API,
 * only while the layer is on; no TLS probe is added. Lot UI-3b: the cert-manager's status (its node),
 * each domain's challenge (the issuance path), the lock of the selected domain's terminating node.
 */
import { createContext, useContext, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { certManagerApi } from '../../services/api';
import type { CertManagerStatus } from '../../services/certManagerApi';
import type { Challenge, PathKind } from '../../lib/issuancePath';

export interface CertLayer {
  on: boolean;
  masterTlsSource: string | null;
  /** Domain ids with a certificate failing to renew (or expired). */
  failing: ReadonlySet<string>;
  /** UI-3b: how each domain's certificate is validated (from the inventory, CD's own rows first). */
  challengeByDomain?: ReadonlyMap<string, Challenge>;
  /** UI-3b: the cert-manager's status (its node). */
  status?: CertManagerStatus;
  /** UI-3b: the node where the SELECTED domain's TLS ends — it shows the lock. */
  lock?: { nodeId: string; kind: PathKind } | null;
}

const OFF: CertLayer = { on: false, masterTlsSource: null, failing: new Set() };
export const CertLayerContext = createContext<CertLayer>(OFF);
export const useCertLayer = (): CertLayer => useContext(CertLayerContext);

const KEY = 'canvas-cert-layer';
const stored = () => { try { return localStorage.getItem(KEY) === 'true'; } catch { return false; } };

/** The toggle, and the layer's data while it is on. */
export function useCertLayerState(): { layer: CertLayer; toggle: () => void } {
  const [on, setOn] = useState(stored);
  const { data: status } = useQuery({ queryKey: ['cert-manager'], queryFn: certManagerApi.getStatus, enabled: on, refetchInterval: 60_000 });
  const { data: certs } = useQuery({ queryKey: ['cert-inventory', {}], queryFn: () => certManagerApi.inventory(), enabled: on, refetchInterval: 5 * 60_000 });
  const toggle = () => setOn((v) => { try { localStorage.setItem(KEY, String(!v)); } catch { /* per-browser convenience only */ } return !v; });
  if (!on) return { layer: OFF, toggle };
  const failing = new Set((certs ?? []).filter((c) => (c.state === 'FAILING' || c.state === 'EXPIRED') && c.cran.domain).map((c) => c.cran.domain!.id));
  const challengeByDomain = new Map<string, Challenge>();
  for (const c of [...(certs ?? [])].sort((a, b) => Number(a.owner.kind !== 'CD') - Number(b.owner.kind !== 'CD'))) {
    if (c.cran.domain && !challengeByDomain.has(c.cran.domain.id)) challengeByDomain.set(c.cran.domain.id, c.challenge);
  }
  return { layer: { on, masterTlsSource: status?.state?.summary?.masterTlsSource ?? null, failing, challengeByDomain, status }, toggle };
}
