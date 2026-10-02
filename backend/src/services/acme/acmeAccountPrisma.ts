// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * EXP02-ACME — Prisma-backed AcmeAccountStore. The account private key is
 * encrypted at rest with the SAME AES-256-GCM helper that protects OvhCredential
 * (utils/encryption.ts), NOT the CBC-without-tag of cryptoHelpers.ts. Keyed by
 * directory URL so staging and prod accounts are stored as distinct rows.
 */
import prisma from '../../config/database.js';
import { encrypt, decrypt } from '../../utils/encryption.js';
import type { AcmeAccountStore } from './acmeAccount.js';

export function prismaAcmeAccountStore(): AcmeAccountStore {
  return {
    async load(directory) {
      const row = await prisma.acmeAccount.findUnique({ where: { directory } });
      if (!row) return null;
      const accountKeyPem = decrypt(row.accountKeyEnc);
      if (!accountKeyPem) throw new Error('failed to decrypt ACME account key');
      return { accountKeyPem, accountUrl: row.accountUrl };
    },
    async saveKey(directory, accountKeyPem) {
      const accountKeyEnc = encrypt(accountKeyPem);
      if (!accountKeyEnc) throw new Error('failed to encrypt ACME account key');
      // Never overwrite an existing key (update: {}).
      await prisma.acmeAccount.upsert({
        where: { directory },
        create: { directory, accountKeyEnc },
        update: {},
      });
    },
    async saveUrl(directory, accountUrl) {
      await prisma.acmeAccount.update({ where: { directory }, data: { accountUrl } });
    },
  };
}
