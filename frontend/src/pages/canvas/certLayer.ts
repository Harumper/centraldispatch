// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-3a — the canvas' certificate layer: a toggle (remembered per browser) and what the domain
 * blocks need to draw it — the Master's TLS source (the cert-manager's health) and the domains whose
 * renewal is failing (the certificate inventory, lot UI-1). Read from the database through the API,
 * only while the layer is on; no TLS probe is added. Lot UI-3b: the cert-manager's status (its node).
 * T4: the issuance-path overlay (and its lock) is gone — the permanent « provides » links (T3) say it.
 */
import { createContext, useContext, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { certManagerApi, domainApi } from '../../services/api';
import { redundantRows, servedFilesOf } from '../../lib/certRedundancy';
import type { Domain } from '../../types/models';
import type { CertManagerStatus } from '../../services/certManagerApi';

export interface CertLayer {
  on: boolean;
  masterTlsSource: string | null;
  /** Domain ids with a certificate failing to renew (or expired). */
  failing: ReadonlySet<string>;
  /** UI-3b: the cert-manager's status (its node). */
  status?: CertManagerStatus;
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
  const { data: domains } = useQuery<Domain[]>({ queryKey: ['domains'], queryFn: () => domainApi.getDomains().then((r) => r.data), enabled: on });
  const toggle = () => setOn((v) => { try { localStorage.setItem(KEY, String(!v)); } catch { /* per-browser convenience only */ } return !v; });
  if (!on) return { layer: OFF, toggle };
  // A redundant covered row (lib/certRedundancy) is not a failing domain — the same truth as its badge.
  const redundant = redundantRows({ all: certs ?? [], servedFiles: servedFilesOf(status), domainCheck: (id) => domains?.find((d) => d.id === id)?.certCheckStatus });
  const failing = new Set((certs ?? []).filter((c) => (c.state === 'FAILING' || c.state === 'EXPIRED') && c.cran.domain && !redundant.has(c.id)).map((c) => c.cran.domain!.id));
  return { layer: { on, masterTlsSource: status?.state?.summary?.masterTlsSource ?? null, failing, status }, toggle };
}
