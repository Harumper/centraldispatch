// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle, lot 2 — the channel the Master's ACME router uses to reach CD's HTTP-01
 * endpoint: an app-owned network `cd-acme-<master>` holding ONLY the Master and the cert-manager
 * (lot CM — alias `cd-certs`; it was the API before), like cd-err-* for the error pages. Needed only
 * while the Master serves CD's certificates (files mode). Idempotent, never throws (a failure only
 * delays HTTP-01 issuance — DNS-01 does not use it); re-run at API start, after the cert-manager is
 * provisioned and after each Master (re)deploy, since a recreated container loses its extra networks.
 */
import os from 'node:os';
import type Docker from 'dockerode';
import { docker, findContainerByName, ensureControlNetwork, connectContainerToNetwork } from '../../traefik/dockerClient.js';
import { CERT_MANAGER_ALIAS, CERT_MANAGER_NAME } from '../../certManager/role.js';
import { API_ALIAS } from './fileTls.js';

export const acmeNetworkName = (masterContainerName: string) => `cd-acme-${masterContainerName.replace(/^traefik-/, '')}`;

export async function ensureAcmeChannel(master: { containerName: string }, client: Docker = docker): Promise<boolean> {
  try {
    if (!(await findContainerByName(master.containerName, { client }))) return false; // not deployed yet
    const certs = await findContainerByName(CERT_MANAGER_NAME, { client });
    if (!certs) return false; // the cert-manager is not provisioned yet: done when it is
    const name = acmeNetworkName(master.containerName);
    await ensureControlNetwork(name);
    await connectContainerToNetwork(name, master.containerName);
    const network = client.getNetwork(name);
    const members = (await network.inspect()) as { Containers?: Record<string, unknown> };
    if (!members.Containers?.[certs.Id]) await network.connect({ Container: certs.Id, EndpointConfig: { Aliases: [CERT_MANAGER_ALIAS] } });
    return true;
  } catch (error) {
    console.warn(`[Certs] ACME channel for ${master.containerName} not ready:`, (error as Error).message);
    return false;
  }
}

/** The channel only while the Master serves CD's certificates (files mode); a no-op otherwise. */
export async function ensureAcmeChannelIfFiles(master: { containerName: string }, settings?: { masterTlsSource?: string | null } | null): Promise<boolean> {
  const s = settings !== undefined ? settings
    : await (await import('../../../config/database.js')).default.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true } });
  return s?.masterTlsSource === 'CD_FILES' ? ensureAcmeChannel(master) : false;
}

/**
 * Lot C2 — a Dispatcher's broker channel: the same kind of network (`cd-acme-<dispatcher>`), but the
 * member is the API (alias `cd-api`): the broker (lot 4) stays in the API, the cert-manager only answers
 * the Master's HTTP-01. (Lot CM had pointed it at the cert-manager — the broker calls would have failed.)
 */
export async function ensureApiChannel(instance: { containerName: string }, client: Docker = docker): Promise<boolean> {
  try {
    if (!(await findContainerByName(instance.containerName, { client }))) return false; // not deployed yet
    const me = await client.getContainer(os.hostname()).inspect().catch(() => null);
    if (!me) return false; // the API is not in a container it can inspect (tests, bare metal)
    const name = acmeNetworkName(instance.containerName);
    await ensureControlNetwork(name);
    await connectContainerToNetwork(name, instance.containerName);
    const network = client.getNetwork(name);
    const members = (await network.inspect()) as { Containers?: Record<string, unknown> };
    if (!members.Containers?.[me.Id]) await network.connect({ Container: me.Id, EndpointConfig: { Aliases: [API_ALIAS] } });
    return true;
  } catch (error) {
    console.warn(`[DispatcherTls] broker channel for ${instance.containerName} not ready:`, (error as Error).message);
    return false;
  }
}
