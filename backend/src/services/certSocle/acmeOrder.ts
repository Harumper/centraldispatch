// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle — the ACME order port over acme-client: any name set, DNS-01 or HTTP-01, any
 * directory. The account is the EXP-02 one (encrypted, one per directory: staging and production
 * never mix). Authorizations the server reuses (already valid) need no challenge. A FRESH key pair per certificate (never reused across renewals); the CSR carries
 * every name. Exercised for real on the Pebble bench, not in unit tests.
 */
import prisma from '../../config/database.js';
import { ensureAccount, type AcmeRegistrar } from '../acme/acmeAccount.js';
import { prismaAcmeAccountStore } from '../acme/acmeAccountPrisma.js';
import type { AcmeOrderPort, ChallengeType, OrderChallenge } from './issuer.js';

async function accountEmail(): Promise<string> {
  const s = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { acmeEmail: true } });
  const email = s?.acmeEmail || process.env.EXP02_ACME_ACCOUNT_EMAIL;
  if (!email) throw new Error('no ACME e-mail configured (Settings → ACME e-mail)');
  return email;
}

export async function buildAcmeOrderPort(directoryUrl: string): Promise<AcmeOrderPort> {
  const acme = await import('acme-client');
  const email = await accountEmail();
  const registrar: AcmeRegistrar = {
    async generateKey() { return (await acme.crypto.createPrivateKey()).toString(); },
    async register(accountKeyPem, existingUrl) {
      const c = new acme.Client({ directoryUrl, accountKey: accountKeyPem, accountUrl: existingUrl ?? undefined });
      await c.createAccount({ termsOfServiceAgreed: true, contact: [`mailto:${email}`] });
      return { accountUrl: c.getAccountUrl() };
    },
  };
  const { accountKeyPem, accountUrl } = await ensureAccount(prismaAcmeAccountStore(), registrar, directoryUrl);
  const client = new acme.Client({ directoryUrl, accountKey: accountKeyPem, accountUrl });

  let order: Awaited<ReturnType<typeof client.createOrder>> | null = null;
  let csr: Buffer | null = null;
  let privateKey = '';
  let challenges: import('acme-client').Challenge[] = [];

  return {
    async prepare(names: string[], type: ChallengeType): Promise<OrderChallenge[]> {
      const [key, request] = await acme.crypto.createCsr({ commonName: names[0], altNames: names });
      privateKey = key.toString(); csr = request;
      order = await client.createOrder({ identifiers: names.map((value) => ({ type: 'dns', value })) });
      challenges = [];
      const out: OrderChallenge[] = [];
      for (const authz of await client.getAuthorizations(order)) {
        // A still-valid authorization is REUSED by the server (Let's Encrypt keeps them ~30 days):
        // no challenge to answer — re-completing it is refused ("status valid, only pending").
        if (authz.status === 'valid') continue;
        const value = (authz.identifier as { value: string }).value; // typed `unknown` by acme-client
        const challenge = authz.challenges.find((c) => c.type === type);
        if (!challenge) throw new Error(`no ${type} challenge offered for ${value}`);
        challenges.push(challenge);
        const identifier = `${authz.wildcard ? '*.' : ''}${value}`;
        out.push({ identifier, type, token: String(challenge.token), keyAuthorization: await client.getChallengeKeyAuthorization(challenge) });
      }
      return out;
    },
    async finalize() {
      if (!order || !csr) throw new Error('finalize before prepare');
      for (const c of challenges) await client.completeChallenge(c);
      for (const c of challenges) await client.waitForValidStatus(c);
      // Download from the order AS FINALIZED (it carries the certificate URL); the pre-finalize
      // object lacks it when every authorization was reused and nothing was polled in between.
      const finalized = await client.finalizeOrder(order, csr);
      return { certificate: await client.getCertificate(finalized), privateKey };
    },
  };
}
