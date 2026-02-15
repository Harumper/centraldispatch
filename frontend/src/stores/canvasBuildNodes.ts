import type { Node, Edge } from 'reactflow';
import { getBestHandles, Position } from './canvasEdgeUtils';
import type { TraefikInstance, Domain, Service } from '../types/models';

interface CanvasState {
  serviceGroups?: Record<string, { position: Position }>;
}

const SERVICE_GROUP_THRESHOLD = 5;

/**
 * Build canvas nodes and edges from API data.
 * Extracted from canvasStore to keep it under 300 lines.
 */
export function buildCanvasFromApi(
  traefikInstances: TraefikInstance[],
  domains: Domain[],
  services: Service[] = [],
  canvasState: CanvasState | null = null
): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = [];
  const edges: Edge[] = [];

  const traefikPositions: Record<string, Position> = {};
  const domainPositions: Record<string, Position> = {};
  const servicePositions: Record<string, Position> = {};
  const serviceGroupPositions: Record<string, Position> = {};
  const wafPositions: Record<string, Position> = {};

  // Add Traefik nodes
  traefikInstances.forEach((traefik) => {
    const position = { x: traefik.positionX || 100, y: traefik.positionY || 100 };
    traefikPositions[traefik.id] = position;
    nodes.push({
      id: `traefik-${traefik.id}`,
      type: 'traefikNode',
      position,
      data: traefik,
    });
  });

  // Add WAF nodes for dispatchers with WAF enabled
  traefikInstances.forEach((traefik) => {
    if (traefik.wafEnabled && traefik.wafContainerName && traefik.parentId) {
      const parentPos = traefikPositions[traefik.parentId];
      const dispatcherPos = traefikPositions[traefik.id];

      if (parentPos && dispatcherPos) {
        const wafPosition = {
          x: (parentPos.x + dispatcherPos.x) / 2,
          y: (parentPos.y + dispatcherPos.y) / 2,
        };
        wafPositions[traefik.id] = wafPosition;

        nodes.push({
          id: `waf-${traefik.id}`,
          type: 'wafNode',
          position: wafPosition,
          data: {
            containerName: traefik.wafContainerName,
            mode: traefik.wafMode,
            level: traefik.wafLevel,
            dispatcherName: traefik.name,
            dispatcherId: traefik.id,
          },
        });
      }
    }
  });

  // Add edges for Traefik parent-child relationships (with WAF if enabled)
  buildTraefikEdges(traefikInstances, traefikPositions, wafPositions, edges);

  // Add Domain nodes
  domains.forEach((domain) => {
    const position = { x: domain.positionX || 400, y: domain.positionY || 100 };
    domainPositions[domain.id] = position;
    nodes.push({
      id: `domain-${domain.id}`,
      type: 'domainNode',
      position,
      data: domain,
    });
  });

  // Add edges from Traefik to Domain
  domains.forEach((domain) => {
    if (domain.traefikId && traefikPositions[domain.traefikId]) {
      const sourcePos = traefikPositions[domain.traefikId];
      const targetPos = domainPositions[domain.id];
      const { sourceHandle, targetHandle } = getBestHandles(sourcePos, targetPos);

      edges.push({
        id: `edge-domain-${domain.id}`,
        source: `traefik-${domain.traefikId}`,
        target: `domain-${domain.id}`,
        sourceHandle,
        targetHandle,
        type: 'smoothstep',
        animated: true,
        style: { stroke: '#0ea5e9', strokeWidth: 2 },
      });
    }
  });

  // Build service nodes and edges (with grouping logic)
  buildServiceNodesAndEdges(
    services, domains, domainPositions, servicePositions,
    serviceGroupPositions, canvasState, nodes, edges
  );

  return { nodes, edges };
}

function buildTraefikEdges(
  traefikInstances: TraefikInstance[],
  traefikPositions: Record<string, Position>,
  wafPositions: Record<string, Position>,
  edges: Edge[]
): void {
  traefikInstances.forEach((traefik) => {
    if (!traefik.parentId || !traefikPositions[traefik.parentId]) return;

    const sourcePos = traefikPositions[traefik.parentId];
    const targetPos = traefikPositions[traefik.id];

    if (traefik.wafEnabled && traefik.wafContainerName && wafPositions[traefik.id]) {
      const wafPos = wafPositions[traefik.id];

      const { sourceHandle: sh1, targetHandle: th1 } = getBestHandles(sourcePos, wafPos);
      edges.push({
        id: `edge-traefik-${traefik.parentId}-waf-${traefik.id}`,
        source: `traefik-${traefik.parentId}`,
        target: `waf-${traefik.id}`,
        sourceHandle: sh1,
        targetHandle: th1,
        type: 'smoothstep',
        animated: true,
        style: { stroke: '#f59e0b', strokeWidth: 2 },
      });

      const { sourceHandle: sh2, targetHandle: th2 } = getBestHandles(wafPos, targetPos);
      edges.push({
        id: `edge-waf-${traefik.id}-traefik-${traefik.id}`,
        source: `waf-${traefik.id}`,
        target: `traefik-${traefik.id}`,
        sourceHandle: sh2,
        targetHandle: th2,
        type: 'smoothstep',
        animated: true,
        style: { stroke: '#f59e0b', strokeWidth: 2 },
      });
    } else {
      const { sourceHandle, targetHandle } = getBestHandles(sourcePos, targetPos);
      edges.push({
        id: `edge-traefik-${traefik.parentId}-${traefik.id}`,
        source: `traefik-${traefik.parentId}`,
        target: `traefik-${traefik.id}`,
        sourceHandle,
        targetHandle,
        type: 'smoothstep',
        animated: true,
        style: { stroke: '#10b981', strokeWidth: 2 },
      });
    }
  });
}

function buildServiceNodesAndEdges(
  services: Service[],
  domains: Domain[],
  domainPositions: Record<string, Position>,
  servicePositions: Record<string, Position>,
  serviceGroupPositions: Record<string, Position>,
  canvasState: CanvasState | null,
  nodes: Node[],
  edges: Edge[]
): void {
  // Count services per domain to decide grouping
  const servicesByDomain: Record<string, Service[]> = {};
  services.forEach((service) => {
    service.routes?.forEach((route) => {
      if (route.domainId) {
        if (!servicesByDomain[route.domainId]) {
          servicesByDomain[route.domainId] = [];
        }
        if (!servicesByDomain[route.domainId].find((s) => s.id === service.id)) {
          servicesByDomain[route.domainId].push(service);
        }
      }
    });
  });

  const groupedServiceIds = new Set<string>();
  const processedDomainGroups = new Set<string>();

  // Create service groups for domains with many services
  Object.entries(servicesByDomain).forEach(([domainId, domainServices]) => {
    if (domainServices.length < SERVICE_GROUP_THRESHOLD) return;

    const domain = domains.find((d) => d.id === domainId);
    const groupId = `service-group-${domainId}`;

    const savedGroupPos = canvasState?.serviceGroups?.[groupId]?.position;
    const domainPos = domainPositions[domainId] || { x: 400, y: 100 };
    const position = savedGroupPos || { x: domainPos.x + 300, y: domainPos.y };

    serviceGroupPositions[groupId] = position;
    processedDomainGroups.add(domainId);

    nodes.push({
      id: groupId,
      type: 'serviceGroupNode',
      position,
      data: {
        name: domain ? `${domain.name} Services` : 'Services',
        domainId,
        services: domainServices,
      },
    });

    domainServices.forEach((s) => groupedServiceIds.add(s.id));

    const { sourceHandle, targetHandle } = getBestHandles(domainPos, position);
    edges.push({
      id: `edge-group-${domainId}`,
      source: `domain-${domainId}`,
      target: groupId,
      sourceHandle,
      targetHandle,
      type: 'smoothstep',
      animated: true,
      style: { stroke: '#f97316', strokeWidth: 2 },
      label: `${domainServices.length} services`,
      labelStyle: { fill: '#9ca3af', fontSize: 10 },
      labelBgStyle: { fill: '#1f2937', fillOpacity: 0.8 },
    });
  });

  // Add individual Service nodes (non-grouped only)
  services.forEach((service) => {
    if (groupedServiceIds.has(service.id)) return;

    const position = { x: service.positionX || 700, y: service.positionY || 100 };
    servicePositions[service.id] = position;
    nodes.push({
      id: `service-${service.id}`,
      type: 'serviceNode',
      position,
      data: service,
    });
  });

  // Add edges from Domain to individual Services (non-grouped only)
  services.forEach((service) => {
    if (groupedServiceIds.has(service.id)) return;

    service.routes?.forEach((route) => {
      if (!route.domainId || !domainPositions[route.domainId]) return;
      if (processedDomainGroups.has(route.domainId)) return;

      const sourcePos = domainPositions[route.domainId];
      const targetPos = servicePositions[service.id];
      const { sourceHandle, targetHandle } = getBestHandles(sourcePos, targetPos);

      edges.push({
        id: `edge-service-${service.id}-domain-${route.domainId}-${route.id || route.subdomain}`,
        source: `domain-${route.domainId}`,
        target: `service-${service.id}`,
        sourceHandle,
        targetHandle,
        type: 'smoothstep',
        animated: true,
        style: { stroke: '#f97316', strokeWidth: 2 },
        label: route.subdomain === '@' ? '/' : route.subdomain,
        labelStyle: { fill: '#9ca3af', fontSize: 10 },
        labelBgStyle: { fill: '#1f2937', fillOpacity: 0.8 },
      });
    });
  });
}
