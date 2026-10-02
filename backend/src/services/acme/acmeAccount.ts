// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * EXP02-ACME — lazy ACME account registration, keyed by ACME directory.
 *
 * Let's Encrypt staging and prod are SEPARATE environments: an account registered
 * against prod does not exist against staging. So the emitter keeps its OWN account
 * PER directory (a distinct row for `acme-staging-v02` vs `acme-v02`), never mixing
 * them. The Master's prod account (its acme.json) is untouched — different directory.
 *
 * Pure orchestration over injected ports so the create-if-absent / reuse-if-present
 * / recover-key-without-url paths are unit-testable without acme-client or prisma.
 */
export interface AcmeAccountStore {
  /** Load the account for a directory (decrypted key), or null. */
  load(directory: string): Promise<{ accountKeyPem: string; accountUrl: string | null } | null>;
  /** Persist the account key for a directory (encrypted at rest). Never overwrites an existing key. */
  saveKey(directory: string, accountKeyPem: string): Promise<void>;
  /** Record the account URL once registration returned it. */
  saveUrl(directory: string, accountUrl: string): Promise<void>;
}

export interface AcmeRegistrar {
  /** Generate a fresh account private key (PEM). */
  generateKey(): Promise<string>;
  /** ACME newAccount — IDEMPOTENT by key: registers, or recovers the existing URL. */
  register(accountKeyPem: string, existingUrl: string | null): Promise<{ accountUrl: string }>;
}

/**
 * Ensure a registered ACME account for `directory`. Safe pattern: persist the KEY
 * first (so a crash after register still has the key), then register (idempotent by
 * key) and persist the URL. Recovers the "key present, URL absent" case.
 */
export async function ensureAccount(
  store: AcmeAccountStore,
  registrar: AcmeRegistrar,
  directory: string,
): Promise<{ accountKeyPem: string; accountUrl: string }> {
  const existing = await store.load(directory);
  let accountKeyPem = existing?.accountKeyPem ?? null;
  let accountUrl = existing?.accountUrl ?? null;

  if (!accountKeyPem) {
    accountKeyPem = await registrar.generateKey();
    await store.saveKey(directory, accountKeyPem); // persist key FIRST
  }

  if (!accountUrl) {
    // newAccount is idempotent by key → registers OR returns the existing account URL.
    accountUrl = (await registrar.register(accountKeyPem, accountUrl)).accountUrl;
    await store.saveUrl(directory, accountUrl);
  }

  return { accountKeyPem, accountUrl };
}
