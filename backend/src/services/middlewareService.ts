// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Middleware Presets Service
 * Pre-configured middlewares for common applications
 */

import type { MiddlewarePreset } from '@prisma/client';
import prisma from '../config/database.js';
import { SYSTEM_PRESETS } from './middleware/presets.js';
import type { CreatePresetData, UpdatePresetData } from './middleware/presets.js';

// Re-export types for consumers
export type { MiddlewarePresetConfig, SystemPreset, CreatePresetData, UpdatePresetData } from './middleware/presets.js';

class MiddlewareService {
  /**
   * Seed system presets into database
   */
  async seedPresets(): Promise<void> {
    console.log('Seeding middleware presets...');

    for (const preset of SYSTEM_PRESETS) {
      try {
        await prisma.middlewarePreset.upsert({
          where: { name: preset.name },
          update: {
            description: preset.description,
            config: preset.config,
            isSystem: true
          },
          create: {
            name: preset.name,
            description: preset.description,
            config: preset.config,
            isSystem: true
          }
        });
        console.log(`  ✓ ${preset.name}`);
      } catch (error: unknown) {
        console.error(`  ✗ ${preset.name}:`, error instanceof Error ? error.message : String(error));
      }
    }

    console.log('Middleware presets seeded.');
  }

  /**
   * Get all presets
   */
  async getAllPresets(): Promise<MiddlewarePreset[]> {
    return prisma.middlewarePreset.findMany({
      orderBy: [
        { isSystem: 'desc' },
        { name: 'asc' }
      ]
    });
  }

  /**
   * Get preset by name
   */
  async getPreset(name: string): Promise<MiddlewarePreset | null> {
    return prisma.middlewarePreset.findUnique({
      where: { name }
    });
  }

  /**
   * Create custom preset
   */
  async createPreset(data: CreatePresetData): Promise<MiddlewarePreset> {
    return prisma.middlewarePreset.create({
      data: {
        name: data.name,
        description: data.description,
        config: data.config,
        isSystem: false
      }
    });
  }

  /**
   * Update preset (only non-system)
   */
  async updatePreset(name: string, data: UpdatePresetData): Promise<MiddlewarePreset> {
    const preset = await prisma.middlewarePreset.findUnique({
      where: { name }
    });

    if (!preset) {
      throw new Error('Preset not found');
    }

    if (preset.isSystem) {
      throw new Error('Cannot modify system presets');
    }

    return prisma.middlewarePreset.update({
      where: { name },
      data: {
        description: data.description,
        config: data.config
      }
    });
  }

  /**
   * Delete preset (only non-system)
   */
  async deletePreset(name: string): Promise<MiddlewarePreset> {
    const preset = await prisma.middlewarePreset.findUnique({
      where: { name }
    });

    if (!preset) {
      throw new Error('Preset not found');
    }

    if (preset.isSystem) {
      throw new Error('Cannot delete system presets');
    }

    // U2: a route keeps preset NAMES in `middlewares`; deleting a referenced preset
    // silently changed routers (the generator drops unknown names). Detach first.
    const routes = await prisma.route.findMany({ where: { middlewares: { array_contains: [name] } }, select: { id: true, name: true } });
    if (routes.length > 0) {
      const err = new Error(`Preset "${name}" is still used by ${routes.length} route(s)`) as Error & { code: string; routes: typeof routes };
      err.code = 'PRESET_IN_USE'; err.routes = routes;
      throw err;
    }

    return prisma.middlewarePreset.delete({
      where: { name }
    });
  }

  /**
   * Convert preset to Traefik middleware config
   */
  async resolvePresets(presetNames: string[]): Promise<Record<string, unknown>> {
    const presets = await prisma.middlewarePreset.findMany({
      where: {
        name: { in: presetNames }
      }
    });

    const merged: Record<string, unknown> = {};
    for (const preset of presets) {
      Object.assign(merged, preset.config as Record<string, unknown>);
    }

    return merged;
  }
}

export default new MiddlewareService();
