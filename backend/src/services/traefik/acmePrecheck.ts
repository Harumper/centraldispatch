// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * ACME email requirement before a deploy, extracted from routes/traefik/deployment (Q1):
 * an instance that will request Let's Encrypt certificates must have an ACME email
 * (instance-level, else global). Same refusal bodies as the inline version.
 */
import prisma from '../../config/database.js';

interface InstanceForAcmePrecheck {
  role: string;
  config?: { acmeEmail?: string | null } | null;
  entryPoints?: Array<{ routingMode: string; certResolver?: string | null }> | null;
  domains?: Array<{ certificateType?: string | null }> | null;
}

export interface AcmeRefusal { status: number; body: Record<string, unknown> }

export async function acmeDeployPrecheck(instance: InstanceForAcmePrecheck): Promise<AcmeRefusal | null> {
  // Check if this instance needs ACME (Let's Encrypt)
  const needsAcme = instance.role === 'MASTER' ||
    instance.entryPoints?.some(ep => ep.routingMode === 'HTTPS' && ep.certResolver === 'letsencrypt') ||
    instance.domains?.some(d => d.certificateType === 'LETSENCRYPT');

  if (needsAcme) {
    // Check instance-level email first, then global settings
    const instanceEmail = instance.config?.acmeEmail;
    const globalSettings = await prisma.appSettings.findUnique({ where: { id: 'default' } });
    const globalEmail = globalSettings?.acmeEmail;

    const acmeEmail = instanceEmail || globalEmail;

    if (!acmeEmail) {
      return { status: 400, body: {
        error: 'ACME email is required for Let\'s Encrypt certificates',
        details: 'Please configure an email address in Settings > ACME Configuration before deploying.',
        code: 'ACME_EMAIL_REQUIRED'
      } };
    }

    if (acmeEmail.endsWith('@example.com')) {
      return { status: 400, body: {
        error: 'Invalid ACME email address',
        details: 'Please use a real email address, not @example.com',
        code: 'ACME_EMAIL_INVALID'
      } };
    }
  }
    return null;
}
