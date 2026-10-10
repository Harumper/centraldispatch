// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 5 — after CD stores a certificate (issuance, renewal): every Dispatcher terminating a CENTRAL
 * domain regenerates its config, so its /certs and dynamic.yml follow (new fingerprint → new file
 * name → hot reload). The config service is imported lazily: it sits above the certificate socle.
 */
import prisma from '../../../config/database.js';
import { CENTRAL_DISPATCHER_WHERE } from './termination.js';

export async function refreshDispatcherTls(): Promise<number> {
  const rows = await prisma.domain.findMany({ where: CENTRAL_DISPATCHER_WHERE, select: { traefikId: true }, distinct: ['traefikId'] });
  const ids = rows.map((r) => r.traefikId).filter((id): id is string => !!id);
  if (!ids.length) return 0;
  const { default: traefikService } = await import('../../traefikService.js');
  for (const id of ids) {
    await traefikService.generateConfig(id).catch((e) => console.error(`[DispatcherTls] refresh of ${id} failed:`, (e as Error).message));
  }
  return ids.length;
}
