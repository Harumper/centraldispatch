// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Étape 5 — the standby host's kit (PURE): a docker compose file and its cd-edge haproxy.cfg.
 *  - `<master>-sb1…N`: Traefik replicas, non-root, read-only on the mirror (<mirror>/<master>/…:
 *    traefik.yml, dynamic/, certs/cd/) — stateless clones, like the lot 3 replicas;
 *  - `<master>-edge`: HAProxy publishing the Master's public ports, PROXY v2 to the replicas, on a
 *    local `cd-edge-<master>` bridge with the SAME subnet as on the primary (the mirrored static
 *    config trusts PROXY protocol from it only);
 *  - `<master>-errors`: the branded error pages (the CentralDispatch image), on a local network;
 *  - every `cd-xh-*` overlay is external: the standby replicas reach the Dispatchers by name.
 * Applied by the operator of the standby host (`docker compose up -d`) — CD has no Docker access there.
 */
import yaml from 'js-yaml';
import { buildHaproxyConfig, ADMIN_SOCKET_IN_EDGE } from '../haproxyConfig.js';
import { edgeName, edgeNetworkName, type PublicEntryPoint } from '../haTopology.js';
import { EDGE_IMAGE, HAPROXY_UID } from '../edge.js';

export interface KitInput {
  master: string; replicas: number; ports: PublicEntryPoint[]; edgeSubnet: string; traefikImage: string;
  xhNetworks: string[]; mirrorRoot: string; errorsImage?: string | null;
}

export const standbyReplicaNames = (master: string, n: number) => Array.from({ length: n }, (_, i) => `${master}-sb${i + 1}`);

export function buildStandbyKit(k: KitInput): { compose: string; haproxyCfg: string } {
  const replicas = standbyReplicaNames(k.master, k.replicas);
  const mirror = `${k.mirrorRoot.replace(/\/$/, '')}/${k.master}`;
  const errNet = `cd-err-${k.master.replace(/^traefik-/, '')}`;
  const edgeNet = edgeNetworkName(k.master);
  const services: Record<string, unknown> = {};
  for (const name of replicas) {
    services[name] = {
      image: k.traefikImage, container_name: name, restart: 'unless-stopped', user: '2000:2000', cap_drop: ['ALL'], cap_add: ['NET_BIND_SERVICE'],
      volumes: [`${mirror}/traefik.yml:/etc/traefik/traefik.yml:ro`, `${mirror}/dynamic:/etc/traefik/dynamic:ro`, `${mirror}/certs/cd:/certs/cd:ro`],
      networks: [edgeNet, errNet, ...k.xhNetworks],
    };
  }
  services[edgeName(k.master)] = {
    image: EDGE_IMAGE, container_name: edgeName(k.master), restart: 'unless-stopped',
    ports: k.ports.map((p) => `${p.port}:${p.port}`),
    volumes: ['./haproxy.cfg:/usr/local/etc/haproxy/haproxy.cfg:ro'],
    // the admin socket's directory belongs to HAProxy's user (as on the primary); hardening as in lot 3
    tmpfs: [`${ADMIN_SOCKET_IN_EDGE.replace(/\/[^/]+$/, '')}:uid=${HAPROXY_UID},gid=${HAPROXY_UID},mode=0700`, '/tmp:rw,noexec,nosuid,size=16m'],
    read_only: true, cap_drop: ['ALL'], cap_add: ['NET_BIND_SERVICE'], security_opt: ['no-new-privileges:true'],
    networks: [edgeNet], depends_on: replicas,
  };
  if (k.errorsImage) {
    services[`${k.master}-errors`] = {
      image: k.errorsImage, container_name: `${k.master}-errors`, restart: 'unless-stopped', user: '65534:65534', read_only: true,
      entrypoint: ['node', 'dist/errorPages/errorServer.js'], working_dir: '/app', environment: ['NODE_ENV=production'],
      cap_drop: ['ALL'], security_opt: ['no-new-privileges:true'], tmpfs: ['/tmp:rw,noexec,nosuid,size=16m'], networks: [errNet],
    };
  }
  const networks: Record<string, unknown> = {
    [edgeNet]: { name: edgeNet, driver: 'bridge', ipam: { config: [{ subnet: k.edgeSubnet }] } },
    [errNet]: { name: errNet, driver: 'bridge' },
    ...Object.fromEntries(k.xhNetworks.map((n) => [n, { name: n, external: true }])),
  };
  const compose = yaml.dump({ name: `cd-standby-${k.master.replace(/^traefik-/, '')}`, services, networks }, { lineWidth: 200 });
  const haproxyCfg = buildHaproxyConfig(k.ports, replicas.map((r, i) => ({ server: `sb${i + 1}`, host: r })));
  return { compose, haproxyCfg };
}
