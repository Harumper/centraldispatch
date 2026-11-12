// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot CM — the cd-certs container spec (PURE), derived from the API's own container only:
 *  - the API's image, entrypoint src/certManager (dist in production, tsx on the dev bind mount);
 *  - the environment it needs and nothing else (database, ENCRYPTION_KEY, the certificate flags,
 *    the paths) + CD_ROLE=cert-manager;
 *  - the API's mounts of the instances directory (tls.yml) and of CERTS_DIR (/certs) — plus, in dev,
 *    the source bind mount and node_modules; NO Docker socket (it never drives Docker);
 *  - the API's compose network(s) (database), no port published, capabilities dropped except what
 *    owning the certificate files needs, read-only root, bounded, a health check on /health.
 * The spec hash label tells drift; replacing it is an explicit gesture (certManagerContainer.ts).
 */
import { createHash } from 'node:crypto';
import type Docker from 'dockerode';
import { CERT_MANAGER_NAME, CERT_MANAGER_PORT, CERT_MANAGER_ROLE } from './role.js';

export const SPEC_LABEL = 'centraldispatch.certmanager.spec';
export const ROLE_LABEL = 'centraldispatch.certmanager';
const ENV_KEYS = ['DATABASE_URL', 'ENCRYPTION_KEY', 'EXP02_WILDCARD_ISSUER', 'CERTS_ACME_DIRECTORY', 'CERTS_ACME_CA_FILE', 'NODE_EXTRA_CA_CERTS', 'TRAEFIK_CONFIG_PATH', 'CERTS_DIR', 'HOST_CERTS_PATH', 'NODE_ENV', 'TZ']; // no APP_VERSION: a per-release value is no engine setting (it churned the spec)

export interface SelfContainer {
  image: string; user?: string; env: Record<string, string | undefined>;
  mounts: Array<{ Type?: string; Name?: string; Source?: string; Destination?: string }>;
  networks: string[]; hasDist: boolean;
}

/** The API's mounts the cert-manager shares (by destination). */
function sharedMounts(self: SelfContainer): Docker.MountSettings[] {
  const wanted = new Set([self.env.TRAEFIK_CONFIG_PATH || '/app/traefik-instances', self.env.CERTS_DIR || '/app/certs', ...(self.hasDist ? [] : ['/app', '/app/node_modules'])]);
  return self.mounts.filter((m) => m.Destination && wanted.has(m.Destination)).map((m) => (m.Type === 'volume'
    ? { Type: 'volume' as const, Source: m.Name!, Target: m.Destination! }
    : { Type: 'bind' as const, Source: m.Source!, Target: m.Destination! }))
    .sort((a, b) => a.Target.localeCompare(b.Target)); // `docker inspect` lists mounts in no stable order: the spec hash must not drift on it
}

/** The compose network(s) the API reaches the database on — never an app-owned cd-* network. */
export const composeNetworks = (networks: string[]) => networks.filter((n) => !n.startsWith('cd-'));

/**
 * Lot E5 — CHOWN / DAC_OVERRIDE / FOWNER only for a ROOT cert-manager (the dev image): without them, root with every
 * capability dropped cannot write the Master's files into its 2000-owned 0700 directory nor hand them to Traefik's uid.
 * Non-root (production, the API's uid 2000 since D3) it writes them as 2000 natively: no capability at all.
 */
const ROOT_CAPS = ['CHOWN', 'DAC_OVERRIDE', 'FOWNER'];
const runsAsRoot = (user: string | undefined) => !user || user === 'root' || /^0(:|$)/.test(user);

export function buildCertManagerSpec(self: SelfContainer): Docker.ContainerCreateOptions {
  const env = ENV_KEYS.filter((k) => self.env[k] !== undefined && self.env[k] !== '').map((k) => `${k}=${self.env[k]}`);
  const [network] = composeNetworks(self.networks);
  const spec: Docker.ContainerCreateOptions = {
    name: CERT_MANAGER_NAME, Image: self.image, WorkingDir: '/app', Cmd: [],
    Entrypoint: self.hasDist ? ['node', 'dist/certManager/main.js'] : ['npx', 'tsx', 'src/certManager/main.ts'],
    ...(self.user ? { User: self.user } : {}),
    Env: [...env, `CD_ROLE=${CERT_MANAGER_ROLE}`, 'HOME=/tmp'],
    Labels: { [ROLE_LABEL]: '1' },
    Healthcheck: { Test: ['CMD', 'node', '-e', `fetch('http://127.0.0.1:${CERT_MANAGER_PORT}/health').then((r)=>process.exit(r.ok?0:1),()=>process.exit(1))`], Interval: 30e9, Timeout: 5e9, Retries: 3, StartPeriod: 60e9 },
    HostConfig: {
      NetworkMode: network, Mounts: sharedMounts(self), ReadonlyRootfs: true,
      CapDrop: ['ALL'], ...(runsAsRoot(self.user) ? { CapAdd: ROOT_CAPS } : {}), SecurityOpt: ['no-new-privileges:true'],
      Tmpfs: { '/tmp': 'rw,nosuid,size=64m' }, RestartPolicy: { Name: 'unless-stopped' }, Memory: 384 * 1024 * 1024, PidsLimit: 128,
      LogConfig: { Type: 'json-file', Config: { 'max-size': '10m', 'max-file': '3' } },
    },
  };
  return { ...spec, Labels: { ...spec.Labels, [SPEC_LABEL]: createHash('sha256').update(JSON.stringify(spec)).digest('hex').slice(0, 16) } };
}
