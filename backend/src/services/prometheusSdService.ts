// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Builds the Prometheus http_sd target list for Traefik instances that have a
 * metricsPort. Prometheus polls this so new instances auto-appear without
 * editing prometheus.yml. Targets are <scrapeHost>:<metricsPort>.
 */
import prisma from '../config/database.js';
import { getSettings } from './appSettingsService.js';

export interface SdTarget {
  targets: string[];
  labels: Record<string, string>;
}

export async function buildSdTargets(): Promise<SdTarget[]> {
  const settings = await getSettings();
  const host = settings.metricsScrapeHost?.trim();
  if (!host) return [];

  const instances = await prisma.traefikInstance.findMany({
    where: { metricsPort: { not: null } },
    select: { containerName: true, metricsPort: true, role: true },
  });

  return instances.map(i => ({
    targets: [`${host}:${i.metricsPort}`],
    labels: {
      project: 'centraldispatch',
      instance: i.containerName,
      role: i.role,
    },
  }));
}
