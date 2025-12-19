/**
 * Middleware Presets Service
 * Pre-configured middlewares for common applications
 */

import prisma from '../config/database.js';

// System presets definitions
const SYSTEM_PRESETS = [
  {
    name: 'cors-permissive',
    description: 'CORS headers permettant toutes origines (dev)',
    config: {
      headers: {
        accessControlAllowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
        accessControlAllowHeaders: ['*'],
        accessControlAllowOriginList: ['*'],
        accessControlMaxAge: 100,
        addVaryHeader: true
      }
    }
  },
  {
    name: 'cors-strict',
    description: 'CORS headers restrictifs (prod)',
    config: {
      headers: {
        accessControlAllowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
        accessControlAllowHeaders: ['Content-Type', 'Authorization'],
        accessControlAllowOriginListRegex: ['^https?://.*\\.yourdomain\\.com$'],
        accessControlMaxAge: 600,
        addVaryHeader: true
      }
    }
  },
  {
    name: 'websocket',
    description: 'Support WebSocket avec timeouts étendus',
    config: {
      headers: {
        customRequestHeaders: {
          'X-Forwarded-Proto': 'https',
          'Connection': 'upgrade'
        }
      }
    }
  },
  {
    name: 'netbird',
    description: 'Configuration Netbird (VPN mesh)',
    config: {
      headers: {
        customRequestHeaders: {
          'X-Forwarded-Proto': 'https',
          'X-Real-IP': ''
        },
        customResponseHeaders: {
          'X-Frame-Options': 'SAMEORIGIN',
          'X-Content-Type-Options': 'nosniff'
        }
      }
    }
  },
  {
    name: 'keycloak',
    description: 'Configuration Keycloak (OAuth/SSO)',
    config: {
      headers: {
        customRequestHeaders: {
          'X-Forwarded-Proto': 'https',
          'X-Forwarded-Host': ''
        },
        sslRedirect: true,
        stsSeconds: 31536000,
        stsIncludeSubdomains: true
      }
    }
  },
  {
    name: 'secure-headers',
    description: 'Headers de sécurité standard',
    config: {
      headers: {
        frameDeny: true,
        sslRedirect: true,
        browserXssFilter: true,
        contentTypeNosniff: true,
        stsIncludeSubdomains: true,
        stsPreload: true,
        stsSeconds: 31536000
      }
    }
  },
  {
    name: 'rate-limit-100',
    description: 'Limite à 100 requêtes par seconde',
    config: {
      rateLimit: {
        average: 100,
        burst: 150,
        period: '1s'
      }
    }
  },
  {
    name: 'rate-limit-10',
    description: 'Limite à 10 requêtes par seconde (API)',
    config: {
      rateLimit: {
        average: 10,
        burst: 20,
        period: '1s'
      }
    }
  },
  {
    name: 'compress',
    description: 'Compression gzip/brotli',
    config: {
      compress: {}
    }
  },
  {
    name: 'retry',
    description: 'Retry automatique (2 tentatives)',
    config: {
      retry: {
        attempts: 2,
        initialInterval: '100ms'
      }
    }
  },
  {
    name: 'forward-auth-keycloak',
    description: 'Authentification via Keycloak',
    config: {
      forwardAuth: {
        address: 'http://keycloak:8080/auth/realms/master/protocol/openid-connect/auth',
        trustForwardHeader: true,
        authResponseHeaders: ['X-Auth-User', 'X-Auth-Roles']
      }
    }
  }
];

class MiddlewareService {
  /**
   * Seed system presets into database
   */
  async seedPresets() {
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
      } catch (error) {
        console.error(`  ✗ ${preset.name}:`, error.message);
      }
    }

    console.log('Middleware presets seeded.');
  }

  /**
   * Get all presets
   */
  async getAllPresets() {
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
  async getPreset(name) {
    return prisma.middlewarePreset.findUnique({
      where: { name }
    });
  }

  /**
   * Create custom preset
   */
  async createPreset(data) {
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
  async updatePreset(name, data) {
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
  async deletePreset(name) {
    const preset = await prisma.middlewarePreset.findUnique({
      where: { name }
    });

    if (!preset) {
      throw new Error('Preset not found');
    }

    if (preset.isSystem) {
      throw new Error('Cannot delete system presets');
    }

    return prisma.middlewarePreset.delete({
      where: { name }
    });
  }

  /**
   * Convert preset to Traefik middleware config
   * @param {string[]} presetNames - List of preset names to apply
   * @returns {Object} Traefik middleware configuration
   */
  async resolvePresets(presetNames) {
    const presets = await prisma.middlewarePreset.findMany({
      where: {
        name: { in: presetNames }
      }
    });

    // Merge all preset configs
    const merged = {};
    for (const preset of presets) {
      Object.assign(merged, preset.config);
    }

    return merged;
  }
}

export default new MiddlewareService();
