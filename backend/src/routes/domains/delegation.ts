// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * GET /api/domains/check-delegation?name=<domain>   (lot 3 ACME)
 * GET /api/domains/check-blocker?name=<domain>      (split-DNS S1)
 * Lot 3 ACME — tells the creation wizard whether `_acme-challenge.<name>` is
 * delegated to the hub zone (authoritative NS lookup), or needs no delegation
 * (local domain / zone of the hub account). Read-only, no state change.
 */
import { Router } from 'express';
import prisma from '../../config/database.js';
import dnsService from '../../services/dnsService.js';
import ovhService from '../../services/ovhService.js';
import { DomainName } from '../../schemas/common.js';
import { checkDelegation } from '../../services/acme/delegationCheck.js';
import { nodeResolverPort } from '../../services/acme/authoritativeResolver.js';
import { checkBlocker } from '../../services/dns/blockerCheck.js';

const router = Router();

router.get('/check-delegation', async (req, res) => {
  const parsed = DomainName.safeParse(String(req.query.name ?? '').toLowerCase());
  if (!parsed.success) {
    return res.status(400).json({ error: 'name must be a valid domain name' });
  }
  try {
    const settings = await prisma.appSettings.findUnique({ where: { id: 'default' } });
    const credential = settings?.acmeCredentialId
      ? await prisma.dnsCredential.findUnique({ where: { id: settings.acmeCredentialId } })
      : null;
    const result = await checkDelegation(parsed.data, {
      hubZone: settings?.acmeDelegationZone ?? null,
      isLocalDomain: (n) => dnsService.isLocalDomain(n),
      listHubZones: credential ? () => ovhService.listDomains(credential) : null,
      resolver: nodeResolverPort(),
    });
    res.json(result);
  } catch (error) {
    console.error('[Domains] check-delegation failed:', error);
    res.status(500).json({ error: 'Failed to check the ACME delegation' });
  }
});

/**
 * Split-DNS S1: is the wildcard-cascade TXT blocker in place for this local
 * sub-domain, and does a probe sub-subdomain stay NXDOMAIN on the authoritative
 * NS and on the public resolvers? Read-only.
 */
router.get('/check-blocker', async (req, res) => {
  const parsed = DomainName.safeParse(String(req.query.name ?? '').toLowerCase());
  if (!parsed.success) {
    return res.status(400).json({ error: 'name must be a valid domain name' });
  }
  try {
    res.json(await checkBlocker(parsed.data, { resolver: nodeResolverPort() }));
  } catch (error) {
    console.error('[Domains] check-blocker failed:', error);
    res.status(500).json({ error: 'Failed to check the TXT blocker' });
  }
});

export default router;
