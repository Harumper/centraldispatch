// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-3b — the issuance path of the SELECTED domain, drawn over the canvas while the certificate
 * layer is on: an edge cd-certs → the node where TLS ends (labelled DNS-01 / HTTP-01, « key » when CD
 * holds it, « no key » when the Dispatcher issues for itself), and the lock on that node. Outside the
 * store: it never enters the tree layout, it follows the selection.
 */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { Edge, Node } from 'reactflow';
import { issuancePath, type IssuanceDomain, type PathKind } from '../../lib/issuancePath';
import { CERT_MANAGER_NODE_ID } from '../../stores/canvasCertManagerNode';
import type { CertLayer } from './certLayer';

export const CERT_PATH_EDGE_ID = 'cert-issuance-path';
const COLOR: Record<PathKind, string> = { central: '#22d3ee', isolated: '#c084fc', traefikAcme: '#22d3ee' };

export function useIssuanceOverlay(layer: CertLayer, nodes: Node[]): { edges: Edge[]; lock: CertLayer['lock'] } {
  const { t } = useTranslation('canvas');
  const selected = layer.on ? nodes.find((n) => n.selected && (n.type === 'domainBlockNode' || n.type === 'domainNode')) : undefined;
  const instances = nodes.filter((n) => n.type === 'traefikNode' || n.type === 'silhouetteNode').map((n) => n.data as { id: string; parentId?: string | null });
  const hasCertManager = nodes.some((n) => n.id === CERT_MANAGER_NODE_ID);
  const domain = selected?.data as IssuanceDomain | undefined;
  const path = domain ? issuancePath(domain, instances, { masterTlsSource: layer.masterTlsSource, challenge: layer.challengeByDomain?.get(domain.id) }) : null;
  const target = path?.terminatingNodeId ?? null;
  const kind = path?.kind ?? null;
  const challenge = path?.challenge ?? null;
  const draw = !!path?.fromCertManager && hasCertManager && !!target;
  return useMemo(() => {
    if (!kind || !target) return { edges: [], lock: null };
    const edges: Edge[] = draw ? [{
      id: CERT_PATH_EDGE_ID, source: CERT_MANAGER_NODE_ID, target, sourceHandle: 'bottom', targetHandle: 'top', type: 'smoothstep',
      animated: true, focusable: false, deletable: false, zIndex: 10,
      label: t(`certLayer.path.${kind}`, { challenge: challenge === 'HTTP01' ? 'HTTP-01' : 'DNS-01' }),
      labelStyle: { fill: '#e5e7eb', fontSize: '0.7rem' }, labelBgStyle: { fill: '#111827' },
      style: { stroke: COLOR[kind], strokeWidth: 2.5, ...(kind === 'isolated' ? { strokeDasharray: '6 4' } : {}) },
      data: { certPath: kind },
    }] : [];
    return { edges, lock: { nodeId: target, kind } };
  }, [kind, target, challenge, draw, t]);
}
