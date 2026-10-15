// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * WAF Status Operations
 * Status checks, logs retrieval, exclusion queries, and container listing.
 */

import Docker from 'dockerode';
import type { Prisma } from '@prisma/client';
type JsonValue = Prisma.JsonValue;
import prisma from '../../config/database.js';
import { getExclusionPresets as getPresetsFromConfig, type ExclusionPreset } from './wafConfigGenerator.js';
import { wafImageState, type WafImageState } from './wafImage.js';

const docker: Docker = new Docker({ socketPath: '/var/run/docker.sock' });

/** A route returned by getRoutesForDispatcher with its domain relation */
export interface DispatcherRoute {
  id: string;
  name: string;
  [key: string]: unknown;
}

export interface WafExclusionsResult {
  enabled: boolean;
  exclusions: JsonValue[];
}

export interface WafStatus {
  enabled: boolean;
  status: string;
  containerName?: string;
  mode?: string;
  level?: string;
  routesTotal?: number;
  // Actual Docker network the WAF container is attached to (from docker
  // inspect, not derived) — single source for the UI's Network card.
  // Null when the container is absent (NOT_DEPLOYED / NOT_FOUND).
  // Post-v1 companion: also expose masterRoutingApplied here (route-flip state
  // currently only known from the deploy response, lost on refresh).
  network: string | null;
  exclusions: JsonValue[];
  // Lot 1: the image the container runs vs the pinned target (CRS / ModSecurity
  // versions + date). `running` is null when there is no container.
  image: WafImageState;
}

export interface WafLogsResult {
  logs: string;
  error?: string;
}

export interface WafContainerInfo {
  id: string;
  name: string;
  state: string;
  status: string;
  dispatcherId: string;
  dispatcherName: string;
}

/** Fetch all routes for a dispatcher */
export async function getRoutesForDispatcher(dispatcherId: string): Promise<DispatcherRoute[]> {
  const domains = await prisma.domain.findMany({
    where: { traefikId: dispatcherId },
    include: {
      routes: {
        where: { enabled: true },
        include: { domain: true }
      }
    }
  });

  const routes: DispatcherRoute[] = [];
  for (const domain of domains) {
    routes.push(...domain.routes);
  }
  return routes;
}

/** Get WAF exclusions for a dispatcher */
export async function getExclusions(dispatcherId: string): Promise<WafExclusionsResult> {
  const dispatcher = await prisma.traefikInstance.findUnique({
    where: { id: dispatcherId },
    select: { wafExclusions: true, wafEnabled: true }
  });

  return {
    enabled: dispatcher?.wafEnabled || false,
    exclusions: (dispatcher?.wafExclusions as JsonValue[]) || []
  };
}

/** Get common exclusion presets (delegates to config generator) */
export function getExclusionPresets(): ExclusionPreset[] {
  return getPresetsFromConfig();
}

/** Get WAF status for a dispatcher */
export async function getStatus(dispatcherId: string): Promise<WafStatus> {
  const dispatcher = await prisma.traefikInstance.findUnique({
    where: { id: dispatcherId }
  });

  if (!dispatcher?.wafContainerName) {
    return {
      enabled: dispatcher?.wafEnabled || false,
      status: 'NOT_DEPLOYED',
      network: null,
      image: wafImageState(null),
      exclusions: (dispatcher?.wafExclusions as JsonValue[]) || []
    };
  }

  try {
    const container = docker.getContainer(dispatcher.wafContainerName);
    const info = await container.inspect();

    const routes = await getRoutesForDispatcher(dispatcherId);
    // The WAF sidecar is created on a single cd-ctrl-* network; if it ever has
    // several (manual attach), prefer the control network, else the first one.
    const networks = Object.keys(info.NetworkSettings?.Networks ?? {});
    const network = networks.find(n => n.startsWith('cd-ctrl-')) ?? networks[0] ?? null;

    return {
      enabled: dispatcher.wafEnabled,
      status: info.State.Running ? 'RUNNING' : 'STOPPED',
      containerName: dispatcher.wafContainerName,
      mode: dispatcher.wafMode,
      level: dispatcher.wafLevel,
      routesTotal: routes.length,
      network,
      image: wafImageState(info.Config?.Image ?? null),
      exclusions: (dispatcher.wafExclusions as JsonValue[]) || []
    };
  } catch (err: unknown) {
    if ((err as { statusCode?: number }).statusCode === 404) {
      return {
        enabled: dispatcher.wafEnabled,
        status: 'NOT_FOUND',
        network: null,
        image: wafImageState(null),
        exclusions: (dispatcher.wafExclusions as JsonValue[]) || []
      };
    }
    throw err;
  }
}

/** Get WAF container logs */
export async function getLogs(dispatcherId: string, lines: number = 100): Promise<WafLogsResult> {
  const dispatcher = await prisma.traefikInstance.findUnique({
    where: { id: dispatcherId }
  });

  if (!dispatcher?.wafContainerName) return { logs: '' };

  try {
    const container = docker.getContainer(dispatcher.wafContainerName);
    const logs = await container.logs({
      stdout: true,
      stderr: true,
      tail: lines,
      timestamps: true
    });

    const rawLog = logs.toString('utf8');
    // eslint-disable-next-line no-control-regex
    const cleanedLog = rawLog.replace(/[\x00-\x08]/g, '');
    const logString = cleanedLog
      .split('\n')
      .filter((line: string) => line.trim())
      .join('\n');

    return { logs: logString };
  } catch (err: unknown) {
    return { logs: '', error: err instanceof Error ? err.message : String(err) };
  }
}

/** List all WAF containers */
export async function listContainers(): Promise<WafContainerInfo[]> {
  try {
    const containers = await docker.listContainers({
      all: true,
      filters: { label: ['traefik-manager=waf'] }
    });

    return containers.map((c: Docker.ContainerInfo) => ({
      id: c.Id.substring(0, 12),
      name: c.Names[0].replace('/', ''),
      state: c.State,
      status: c.Status,
      dispatcherId: c.Labels['traefik-manager.dispatcher.id'],
      dispatcherName: c.Labels['traefik-manager.dispatcher']
    }));
  } catch (err: unknown) {
    console.error('[WafService] Error listing containers:', err instanceof Error ? err.message : String(err));
    return [];
  }
}
