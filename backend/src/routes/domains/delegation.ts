/**
 * GET /api/domains/check-delegation?name=<domain>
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

const router = Router();

router.get('/check-delegation', async (req, res) => {
  const parsed = DomainName.safeParse(String(req.query.name ?? '').toLowerCase());
  if (!parsed.success) {
    return res.status(400).json({ error: 'name must be a valid domain name' });
  }
  try {
    const settings = await prisma.appSettings.findUnique({ where: { id: 'default' } });
    const credential = settings?.ovhCredentialId
      ? await prisma.ovhCredential.findUnique({ where: { id: settings.ovhCredentialId } })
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

export default router;
