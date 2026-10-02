// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Prisma } from '@prisma/client';

type JsonValue = Prisma.InputJsonValue | null;

export interface MiddlewarePresetConfig {
  headers?: Record<string, JsonValue>;
  rateLimit?: Record<string, JsonValue>;
  compress?: Record<string, JsonValue>;
  retry?: Record<string, JsonValue>;
  forwardAuth?: Record<string, JsonValue>;
  [key: string]: Record<string, JsonValue> | undefined;
}

export interface SystemPreset {
  name: string;
  description: string;
  config: MiddlewarePresetConfig;
}

export interface CreatePresetData {
  name: string;
  description?: string;
  config: MiddlewarePresetConfig;
}

export interface UpdatePresetData {
  description?: string;
  config?: MiddlewarePresetConfig;
}

export const SYSTEM_PRESETS: SystemPreset[] = [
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
