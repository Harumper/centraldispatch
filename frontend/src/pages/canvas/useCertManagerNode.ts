// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The cd-certs node's data — rebuilt only when what it SHOWS changes (not every heartbeat). UI-3b: while the
 * certificate layer is on (its status comes with the layer). T3: ALWAYS on a domain view, the layer on or off
 * (the cert-manager's status is then read for that view only); the global view keeps the layer's rule.
 * Read from the API (the heartbeat the cert-manager writes) — no probe.
 */
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { certManagerApi } from '../../services/api';
import { certManagerNodeData, type CertManagerNodeData } from '../../stores/canvasCertManagerNode';
import type { CertLayer } from './certLayer';

export function useCertManagerNode(layer: CertLayer, domainView: boolean): CertManagerNodeData | null {
  const { data } = useQuery({ queryKey: ['cert-manager'], queryFn: certManagerApi.getStatus, enabled: domainView && !layer.on, refetchInterval: 60_000 });
  const cm = certManagerNodeData(layer.on ? layer.status : domainView ? data : undefined);
  const key = JSON.stringify(cm);
  return useMemo(() => cm, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}
