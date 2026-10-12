// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot UI-4c — the backend end of a selected domain's issuance path (certificate layer on): its names
 * served by a backend agent → the agent drawn under the domain, the lock on it (TLS ends at the
 * backend), and the line from cd-certs: « key → » when CD holds the key and pushes it (CENTRAL), dashed
 * « no key » when the agent issues for itself (ISOLATED: brokered DNS-01, the public certificate only).
 * Ephemeral and clean (UI-3b's discipline): outside the store and the layout, gone with the selection;
 * read from the certificate inventory and the agents' API — no probe added. A controller: renders nothing.
 */
import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { certManagerApi } from '../../services/api';
import { CERT_MANAGER_NODE_ID } from '../../stores/canvasCertManagerNode';
import { useCertLayer } from '../../pages/canvas/certLayer';
import type { OverlayControllerProps } from '../../pages/canvas/eeOverlays';
import { agentApi } from './agentApi';
import { agentOverlay } from './agentOverlay';

export default function AgentCanvasOverlay({ nodes, onOverlay }: OverlayControllerProps) {
  const { t } = useTranslation('agent');
  const layer = useCertLayer();
  const domainNode = layer.on ? nodes.find((n) => n.selected && (n.type === 'domainBlockNode' || n.type === 'domainNode')) : undefined;
  const { data: certs } = useQuery({ queryKey: ['cert-inventory', {}], queryFn: () => certManagerApi.inventory(), enabled: !!domainNode });
  const { data: agents } = useQuery({ queryKey: ['agents'], queryFn: agentApi.list, enabled: !!domainNode });
  const withCertManager = nodes.some((n) => n.id === CERT_MANAGER_NODE_ID);
  const overlay = useMemo(() => (domainNode && certs ? agentOverlay(domainNode, certs, agents ?? [], withCertManager, t) : null), [domainNode, certs, agents, withCertManager, t]);
  const key = overlay ? JSON.stringify([overlay.nodes.map((n) => [n.id, n.position, n.data]), overlay.edges.map((e) => [e.id, e.label])]) : '';
  useEffect(() => { onOverlay(overlay); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onOverlay(null), [onOverlay]);
  return null;
}
