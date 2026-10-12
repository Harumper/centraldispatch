// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Dockerode container creation for a Traefik instance (+ image pull and the
 * letsencrypt ownership guard). Extracted from composeGenerator (Q1): composeGenerator
 * keeps the docker-compose PREVIEW; this module does the real create.
 */
import path from 'path';
import fs from 'fs/promises';
import Docker from 'dockerode';
import { docker, HOST_CONFIG_PATH, connectContainerToNetwork, isExternal } from './dockerClient.js';
import { instanceBinds } from './instanceMounts.js';
import { masterServesFiles, TLS_SOURCE_LABEL } from './acmeEmitter.js';
import { STATIC_HASH_LABEL, ENV_FINGERPRINT_LABEL, hashText, envFingerprint } from './staticDrift.js';
import { resolveTraefikImage } from '../appSettingsService.js';
import { dockerPortConfig } from './portBindings.js';
import { buildDnsEnvVars } from './dnsEnvVars.js';
import { TRAEFIK_RUN_UID, TRAEFIK_RUN_GID, type CredentialContext, type InstanceForDeploy } from './composeGenerator.js';
import { masterHaHooks } from '../../eeRegistry.js';
import { TLS_SOURCE_MARKER } from '../certSocle/master/masterTls.js';
import { BROKER_IDENTITY_LABEL, brokerIdentityLabel } from './dispatcherTls/identityLabel.js';

/**
 * Ensure an image is present locally, pulling it if missing. Without this,
 * createContainer fails with "no such image" when the configured Traefik
 * image isn't cached — which can leave an instance down after a recreate.
 */
export async function ensureImagePulled(image: string): Promise<void> {
  try {
    await docker.getImage(image).inspect();
    return; // already present
  } catch {
    // not cached locally — pull below
  }
  await new Promise<void>((resolve, reject) => {
    docker.pull(image, (err: Error | null, stream: NodeJS.ReadableStream) => {
      if (err) return reject(err);
      docker.modem.followProgress(stream, (e: Error | null) => (e ? reject(e) : resolve()));
    });
  });
}

/**
 * Create a Docker container for a Traefik instance using Dockerode
 * @param instance - The instance with entryPoints, config, etc.
 * @param configPath - The config directory path
 * @param credentialContext - { globalSettings, ovhCredential } for DNS challenge env vars
 * @returns The created Docker container
 */
export async function createContainer(
  instance: InstanceForDeploy,
  configPath: string,
  credentialContext: CredentialContext = {},
  networks: string[] = []
): Promise<Docker.Container> {
  // A2: an instance MUST have at least one resolved network. deployInstance always
  // passes a non-empty plan.applied (DISPATCHER → [cd-ctrl-self]; MASTER → never
  // empty via the transition-safety unshift). An empty set here means that
  // invariant was broken upstream → fail loud (before any image pull / chown)
  // rather than silently landing on the removed flat traefik_network.
  if (networks.length === 0) {
    throw new Error(`[composeGenerator] no resolved network for ${instance.containerName} — aborting create`);
  }

  const image: string = await resolveTraefikImage();
  const hostPath: string = path.join(HOST_CONFIG_PATH, instance.containerName);
  // Same mappings as the compose preview, and as the stale-container check in deployInstance.
  const { ExposedPorts, PortBindings } = dockerPortConfig(masterHaHooks()?.withHaPorts(instance, credentialContext.globalSettings) ?? instance); // ee Master HA: behind the edge, no public host port

  const Env: string[] = buildDnsEnvVars(credentialContext, instance);

  // B4: remember what this container starts with, so a later static change
  // (traefik.yml content, injected ACME credential) can be flagged "recreate required".
  const staticYml = await fs.readFile(path.join(configPath, 'traefik.yml'), 'utf-8').catch(() => '');
  const Labels: Record<string, string> = {
    'traefik-manager': 'instance',
    [STATIC_HASH_LABEL]: hashText(staticYml),
    [ENV_FINGERPRINT_LABEL]: envFingerprint(credentialContext, instance),
    // lot C1: what this Master's static config serves from — until it is recreated, CD keeps its files in place
    ...(instance.role === 'MASTER' ? { [TLS_SOURCE_LABEL]: masterServesFiles(instance, credentialContext.globalSettings) ? 'CD_FILES' : 'TRAEFIK_ACME' } : {}),
    // lot C2: which broker identity secret this Dispatcher holds (a hash) — a rotation becomes a visible drift
    ...(brokerIdentityLabel(Env) ? { [BROKER_IDENTITY_LABEL]: brokerIdentityLabel(Env)! } : {}),
  };

  const containerConfig: Docker.ContainerCreateOptions = {
    Image: image,
    name: instance.containerName,
    Labels,
    // A3/NONROOT: run the instance as a non-root user.
    User: `${TRAEFIK_RUN_UID}:${TRAEFIK_RUN_GID}`,
    ExposedPorts,
    Env: Env.length > 0 ? Env : undefined,
    HostConfig: {
      // A1/EXP-01: Docker socket deliberately NOT bound (dead — all instances
      // use providers.file). Removing it breaks nothing; the api keeps dockerproxy.
      // Same mounts as the compose preview (instanceMounts.ts): C4 /certs Master-only; a Master
      // serving CD's certificates (lot 2) has no /letsencrypt.
      Binds: instanceBinds(instance, hostPath, credentialContext.globalSettings),
      // A3/NONROOT: drop every capability, keep only NET_BIND_SERVICE so the
      // non-root process can still bind privileged ports 80/443.
      CapDrop: ['ALL'],
      CapAdd: ['NET_BIND_SERVICE'],
      RestartPolicy: { Name: 'unless-stopped' },
      // A2-PREFLIGHT: primary network = first of the validated `applied` set
      // (computed by deployInstance via the preflight controller). Guaranteed
      // non-empty by the guard above — no flat-network fallback.
      NetworkMode: networks[0]
    }
  };

  if (Object.keys(PortBindings).length > 0) {
    containerConfig.HostConfig!.PortBindings = PortBindings;
  }

  // A3/NONROOT: make /letsencrypt owned by the runtime UID before start. For the
  // Master (the only instance carrying acme.json) this also enforces acme.json is
  // 600 + uid 2000, aborting otherwise to avoid Let's Encrypt re-issuance. For
  // dispatchers (empty /letsencrypt) it is a no-op on acme.json.
  if (!masterServesFiles(instance, credentialContext.globalSettings)) await ensureLetsencryptOwnership(configPath, instance.role);

  // Pull the image first so creation never fails on a missing local image.
  await ensureImagePulled(image);

  const container: Docker.Container = await docker.createContainer(containerConfig);
  // lot CM: the same fact as the label, readable by the cert-manager (no Docker access) — written once the container exists
  if (instance.role === 'MASTER') await fs.writeFile(path.join(configPath, TLS_SOURCE_MARKER), `${Labels[TLS_SOURCE_LABEL]}\n`);

  // A2: multi-homing. Docker accepts ONE network at create (NetworkMode); attach
  // the remaining validated networks BEFORE start so DNS-by-name is ready at boot.
  // Re-applied on every (re)create → persistent multi-homing, no manual connect.
  // External cd-ext-* use allowMissing so an absent external stack never aborts.
  for (const net of networks.slice(1)) {
    await connectContainerToNetwork(net, instance.containerName, { allowMissing: isExternal(net) });
  }

  await container.start();
  return container;
}

/**
 * A3/NONROOT — make <configPath>/letsencrypt usable by the non-root runtime UID,
 * WITHOUT ever re-issuing certificates. Two regimes by role:
 *
 *  - ALL roles: chown the dir (and any present entries) to the runtime UID/GID and
 *    chmod the DIRECTORY only to 700. `chown(2)` does NOT change st_mode, so an
 *    existing acme.json keeps its 600. All steps are best-effort and the entry
 *    loop is a no-op when /letsencrypt is empty (dispatchers) — it never touches
 *    a non-existent acme.json and never throws on an empty dir.
 *
 *  - MASTER only (the sole instance carrying acme.json): additionally re-affirm
 *    acme.json to 600 and VERIFY it is exactly 600 + owned by the runtime UID
 *    before start. If not, THROW — aborting the deploy rather than letting Traefik
 *    crash-loop or silently re-issue (Let's Encrypt rate-limit guard). A missing
 *    acme.json (first issuance) is allowed.
 *
 * Dispatchers get NO acme.json treatment — their /letsencrypt is empty by design.
 * The API must run as root for chown to take effect; otherwise the Master verify
 * step catches a still-root-owned acme.json and aborts cleanly.
 */
export async function ensureLetsencryptOwnership(configPath: string, role: string): Promise<void> {
  const leDir = path.join(configPath, 'letsencrypt');
  const acmeFile = path.join(leDir, 'acme.json');
  await fs.mkdir(leDir, { recursive: true });

  // Ownership best-effort — chown preserves the mode. No-op on entries if empty.
  await fs.chown(leDir, TRAEFIK_RUN_UID, TRAEFIK_RUN_GID).catch(() => {});
  for (const entry of await fs.readdir(leDir)) {
    await fs.chown(path.join(leDir, entry), TRAEFIK_RUN_UID, TRAEFIK_RUN_GID).catch(() => {});
  }
  await fs.chmod(leDir, 0o700).catch(() => {}); // directory only, never recursive

  // acme.json treatment is MASTER-only. Dispatchers have an empty /letsencrypt.
  if (role !== 'MASTER') return;

  await fs.chmod(acmeFile, 0o600).catch(() => {}); // re-affirm 600 if present
  try {
    const st = await fs.stat(acmeFile);
    const mode = st.mode & 0o777;
    if (mode !== 0o600 || st.uid !== TRAEFIK_RUN_UID) {
      throw new Error(
        `[A3/NONROOT] acme.json must be 600 and owned by uid ${TRAEFIK_RUN_UID} ` +
        `(got mode ${mode.toString(8)}, uid ${st.uid}) — aborting start to avoid ` +
        `Let's Encrypt re-issuance`
      );
    }
  } catch (e: unknown) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return; // no acme.json yet (first issuance) → OK
    throw e;
  }
}
