// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import traefikService from '../../services/traefikService.js';
import { requirePermission } from '../../middleware/roleAuth.js';

const router = Router();

// ===========================================
// Wildcard SANs Auto-Detection
// ===========================================

/**
 * Extract required wildcard SANs from subdomain
 * Example: api.phd.example.com on domain example.com
 * Returns: ['*.phd.example.com'] (for sub-subdomain)
 */
function extractRequiredWildcards(subdomain: string, domainName: string) {
  const wildcards: string[] = [];

  if (!subdomain || subdomain === '@') {
    return wildcards;
  }

  // Split subdomain into parts
  const parts = subdomain.split('.');

  // If subdomain has more than 1 part, it's a sub-subdomain
  // e.g., api.phd -> parts = ['api', 'phd']
  // We need *.phd.domainName
  if (parts.length > 1) {
    // Remove the first part (the actual subdomain) and create wildcard for the rest
    const parentSubdomain = parts.slice(1).join('.');
    wildcards.push(`*.${parentSubdomain}.${domainName}`);
  }

  return wildcards;
}

interface WildcardSuggestion {
  wildcard: string;
  routes: Array<{ subdomain: string; name: string }>;
  isConfigured: boolean;
  isMissing: boolean;
  isUnused?: boolean;
}

/**
 * Analyze all routes for a domain and return required wildcard SANs
 */
async function analyzeRoutesForWildcards(domainId: string) {
  const domain = await prisma.domain.findUnique({
    where: { id: domainId },
    include: {
      routes: {
        where: { enabled: true },
        select: { subdomain: true, name: true }
      }
    }
  });

  if (!domain) {
    throw new Error('Domain not found');
  }

  // A3: wildcard SANs only exist in DNS_WILDCARD mode. A per-host domain gets one
  // certificate per Host(); there is nothing to analyse or sync.
  if (domain.certMode === 'HTTP_PER_HOST') {
    return { domainName: domain.name, currentWildcards: domain.wildcardSans || [], suggestions: [] as WildcardSuggestion[], missingCount: 0, unusedCount: 0, perHostMode: true };
  }

  const wildcardMap = new Map(); // wildcard -> routes using it
  const currentWildcards = domain.wildcardSans || [];

  for (const route of domain.routes) {
    const requiredWildcards = extractRequiredWildcards(route.subdomain, domain.name);

    for (const wildcard of requiredWildcards) {
      if (!wildcardMap.has(wildcard)) {
        wildcardMap.set(wildcard, []);
      }
      wildcardMap.get(wildcard).push({
        subdomain: route.subdomain,
        name: route.name,
        fullHost: route.subdomain === '@'
          ? domain.name
          : `${route.subdomain}.${domain.name}`
      });
    }
  }

  // Build result
  const suggestions: WildcardSuggestion[] = [];
  for (const [wildcard, routes] of wildcardMap) {
    suggestions.push({
      wildcard,
      routes,
      isConfigured: currentWildcards.includes(wildcard),
      isMissing: !currentWildcards.includes(wildcard)
    });
  }

  // Also include currently configured wildcards that may not have routes
  for (const configured of currentWildcards) {
    if (!wildcardMap.has(configured)) {
      suggestions.push({
        wildcard: configured,
        routes: [],
        isConfigured: true,
        isMissing: false,
        isUnused: true
      });
    }
  }

  return {
    domainName: domain.name,
    currentWildcards,
    suggestions: suggestions.sort((a, b) => a.wildcard.localeCompare(b.wildcard)),
    missingCount: suggestions.filter(s => s.isMissing).length,
    unusedCount: suggestions.filter(s => s.isUnused).length,
    perHostMode: false
  };
}

// Get wildcard SANs analysis for a domain
router.get('/:id/wildcards/analyze', async (req, res) => {
  try {
    const { id } = req.params;
    const analysis = await analyzeRoutesForWildcards(id);
    res.json(analysis);
  } catch (error) {
    console.error('Error analyzing wildcards:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to analyze wildcards' });
  }
});

// Sync wildcard SANs - add missing wildcards based on routes
router.post('/:id/wildcards/sync', requirePermission('domains:write'), async (req, res) => {
  try {
    const { id } = req.params;
    const { removeUnused } = req.body; // Option to remove unused wildcards

    const analysis = await analyzeRoutesForWildcards(id);
    if (analysis.perHostMode) {
      return res.status(400).json({ error: 'Wildcard SANs do not apply to a domain in HTTP_PER_HOST mode: one certificate is issued per host, nothing to sync.' });
    }

    // Get current wildcards
    let newWildcards = [...analysis.currentWildcards];

    // Add missing wildcards
    const added = [];
    for (const suggestion of analysis.suggestions) {
      if (suggestion.isMissing) {
        newWildcards.push(suggestion.wildcard);
        added.push(suggestion.wildcard);
      }
    }

    // Optionally remove unused wildcards
    const removed: string[] = [];
    if (removeUnused) {
      const usedWildcards = analysis.suggestions
        .filter(s => !s.isUnused)
        .map(s => s.wildcard);

      for (const wc of newWildcards) {
        if (!usedWildcards.includes(wc) && analysis.suggestions.find(s => s.wildcard === wc && s.isUnused)) {
          removed.push(wc);
        }
      }
      newWildcards = newWildcards.filter(wc => !removed.includes(wc));
    }

    // Update domain
    const updated = await prisma.domain.update({
      where: { id },
      data: { wildcardSans: newWildcards }
    });

    // Auto-apply Traefik config if domain is assigned
    if (updated.traefikId) {
      traefikService.autoApplyConfig(updated.traefikId).catch(err => {
        console.error('[Wildcard Sync] Auto-apply failed:', err);
      });
    }

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.DOMAIN,
      resourceType: 'Domain',
      resourceId: id,
      resourceName: updated.name,
      message: `Wildcard SANs synced: added ${added.length}, removed ${removed.length}`,
      userId: req.session?.user?.id
    });

    res.json({
      success: true,
      wildcardSans: newWildcards,
      added,
      removed,
      totalCount: newWildcards.length
    });
  } catch (error) {
    console.error('Error syncing wildcards:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to sync wildcards' });
  }
});

export default router;
