// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Cached accessor for the singleton `AppSettings` row.
 *
 * Reads are served from a module-level cache to keep hot paths (schedulers,
 * health checks, archive cleanup) cheap. Writes invalidate the cache, and
 * settings consumers can subscribe to refresh notifications.
 */
import prisma from '../config/database.js';
import type { AppSettings } from '@prisma/client';
import { TRAEFIK_IMAGE } from './traefik/dockerClient.js';

let cached: AppSettings | null = null;
let cachePromise: Promise<AppSettings> | null = null;

const listeners = new Set<(s: AppSettings) => void>();

async function loadFromDb(): Promise<AppSettings> {
  const existing = await prisma.appSettings.findUnique({ where: { id: 'default' } });
  if (existing) return existing;
  return prisma.appSettings.upsert({
    where: { id: 'default' },
    update: {},
    create: { id: 'default' },
  });
}

export async function getSettings(): Promise<AppSettings> {
  if (cached) return cached;
  if (!cachePromise) cachePromise = loadFromDb().then(s => { cached = s; cachePromise = null; return s; });
  return cachePromise;
}

/** Force a fresh read on next getSettings() call and notify subscribers. */
export async function refreshSettings(): Promise<AppSettings> {
  cached = null;
  cachePromise = null;
  const next = await getSettings();
  for (const listener of listeners) {
    try { listener(next); } catch (err) { console.error('[appSettings] listener failed:', err); }
  }
  return next;
}

/**
 * Effective Traefik image for managed instances:
 * DB setting (traefikImage) → TRAEFIK_IMAGE env → built-in default.
 */
export async function resolveTraefikImage(): Promise<string> {
  const settings = await getSettings();
  return settings.traefikImage?.trim() || TRAEFIK_IMAGE;
}

/** Subscribe to settings changes. Returns the unsubscribe handle. */
export function onSettingsChange(listener: (s: AppSettings) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
