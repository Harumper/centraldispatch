// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * EXP02-ACME — B2 manual, admin-only STAGING run of the wildcard issuer.
 *
 * Obtains a Let's Encrypt STAGING certificate for `*.example.com` + apex to prove
 * the DNS-01 pipeline end-to-end. Deliberately stops there: returns the cert
 * metadata (issuer / SAN / validity) so the operator can confirm it, WITHOUT the
 * private key, WITHOUT writing /certs, WITHOUT touching any certResolver. Depositing
 * the cert and switching the Master is B3.
 *
 * Gated by traefik:admin AND by the EXP02_WILDCARD_ISSUER flag (checked inside
 * issueWildcardCertificate, which also hard-rejects any non-staging directory).
 */
import { Router } from 'express';
import { X509Certificate } from 'node:crypto';
import { requirePermission } from '../../middleware/roleAuth.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import { issueWildcardCertificate } from '../../services/acme/wildcardIssuerPorts.js';

const router = Router();

router.post('/acme/wildcard/staging-run', requirePermission('traefik:admin'), async (req, res) => {
  try {
    // Obtain the STAGING cert in memory (issueWildcardCertificate enforces the flag
    // + staging directory). The private key is NOT returned, NOT logged, NOT stored.
    const { certificate } = await issueWildcardCertificate();

    // Parse the PUBLIC cert only, to prove issuer = Let's Encrypt Staging + SANs.
    const x = new X509Certificate(certificate);

    await logAudit({
      action: AuditAction.CREATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'AcmeStagingRun',
      resourceId: 'wildcard-staging',
      message: `EXP02-ACME staging wildcard obtained (issuer=${x.issuer.replace(/\s+/g, ' ').trim()})`,
      userId: req.session?.user?.id,
    });

    res.json({
      ok: true,
      staging: true,
      issuer: x.issuer,
      subjectAltName: x.subjectAltName,
      validFrom: x.validFrom,
      validTo: x.validTo,
      note: 'STAGING cert obtained in memory — NOT written to /certs, NOT served (that is B3).',
    });
  } catch (error) {
    console.error('[EXP02-ACME] staging run failed:', error);
    res.status(500).json({ ok: false, error: (error as Error).message });
  }
});

export default router;
