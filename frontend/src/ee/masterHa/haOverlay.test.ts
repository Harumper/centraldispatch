// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** Lot UI-4c — the HA overlay of a selected Master: nothing while HA is off; on, the edge in front (drift), the other replicas, the standby hosts, linked. */
import { describe, it, expect } from 'vitest';
import type { Node } from 'reactflow';
import { haOverlay } from './haOverlay';
import type { HaStatus } from './haApi';

const t = (k: string) => k;
const master = { id: 'traefik-m1', type: 'traefikNode', position: { x: 1000, y: 200 }, data: { id: 'm1', parentId: null } } as Node;
const status = (over: Partial<HaStatus> = {}): HaStatus => ({
  active: true, masterTlsSource: 'CD_FILES', masterReplicas: 2, edgeSubnet: '172.30.0.0/24', rolling: null,
  masters: [{ id: 'm1', name: 'master', containerName: 'traefik-master', edge: { name: 'traefik-master-edge', state: 'running', drift: 'image differs' },
    replicas: [{ name: 'traefik-master', server: 'r1', state: 'running', edge: ['UP'] }, { name: 'traefik-master-r2', server: 'r2', state: 'running', edge: ['DOWN'] }],
    standby: [{ id: 's1', name: 'standby-b', online: true, revoked: false, agentVersion: '1.4.0', host: 'b', lastSeenAt: null, lastSyncAt: null, lastError: null }] }],
  ...over,
});

describe('haOverlay (lot UI-4c)', () => {
  it('HA off, or no status yet → nothing', () => {
    expect(haOverlay(master, status({ active: false }), t)).toBeNull();
    expect(haOverlay(master, undefined, t)).toBeNull();
  });
  it('HA on: the edge on the left (drift flagged), the other replica and the standby host on the right — never part of the layout', () => {
    const o = haOverlay(master, status(), t)!;
    expect(o.nodes.map((n) => [n.id, n.position.x, n.position.y, n.type])).toEqual([
      ['ha-edge-m1', 680, 200, 'overlayNode'], ['ha-replica-traefik-master-r2', 1320, 200, 'overlayNode'], ['ha-standby-s1', 1640, 200, 'overlayNode'],
    ]);
    expect(o.nodes[0].data.badges).toEqual([{ text: 'running', tone: 'ok' }, { text: 'canvas.drift', tone: 'warn' }]);
    expect(o.nodes[1].data.badges).toEqual([{ text: 'DOWN', tone: 'bad' }]);
    expect(o.nodes.every((n) => n.selectable === false && n.draggable === false)).toBe(true);
    expect(o.edges.map((e) => [e.source, e.target])).toEqual([['ha-edge-m1', 'traefik-m1'], ['ha-edge-m1', 'ha-replica-traefik-master-r2'], ['traefik-m1', 'ha-standby-s1']]);
  });
});
