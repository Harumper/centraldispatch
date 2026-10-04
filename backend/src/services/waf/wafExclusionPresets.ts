// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Ready-made WAF exclusion presets offered by the UI (OAuth callbacks & co).
 * Extracted from wafConfigGenerator (Q1): static data, no I/O.
 */
import type { ExclusionPreset, WafExclusionItem } from './wafConfigGenerator.js';

/**
 * Add common OAuth exclusion preset
 */
export function getOAuthExclusionPreset(): WafExclusionItem {
  return {
    path: '/oauth/',
    ruleIds: [
      930120,  // LFI - OS File Access
      931130,  // RFI - Off-Domain Reference
      942200,  // SQL Injection - comment obfuscation
      942340,  // SQL Injection - auth bypass
      942430,  // SQL Injection - special characters
    ],
    description: 'OAuth callbacks (Google, Facebook, etc.)'
  };
}

/**
 * Get common exclusion presets
 */
export function getExclusionPresets(): ExclusionPreset[] {
  return [
    {
      id: 'oauth',
      name: 'OAuth Callbacks',
      description: 'Excludes rules that commonly trigger on OAuth callback URLs',
      exclusion: getOAuthExclusionPreset()
    },
    {
      id: 'api-json',
      name: 'JSON API',
      description: 'Excludes rules that trigger on JSON payloads with special characters',
      exclusion: {
        path: '/api/',
        ruleIds: [942430, 942431, 942432],
        description: 'JSON API endpoints'
      }
    },
    {
      id: 'webhooks',
      name: 'Webhooks',
      description: 'Excludes rules for webhook endpoints that receive external data',
      exclusion: {
        path: '/webhook',
        ruleIds: [920420, 942100, 942200, 942430],
        description: 'Webhook endpoints'
      }
    }
  ];
}
