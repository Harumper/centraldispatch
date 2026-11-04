// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lots R3 + D2 — the DNS-01 cert broker is gone: the REAL delegation module, loaded through the ee registry with
 * delegation ON, registers no broker hook and exposes no broker route nor background; its RBAC (grants, gate, client
 * views) is still there. Lot D2: the core no longer carries the broker seam at all — no certBrokerHooks accessor, no
 * brokerAvailable / usesBroker / BROKER_RESOLVER, no broker identity label — and no source file names them.
 */
import { describe, it, expect } from '@jest/globals';
import fs, { existsSync } from 'node:fs';
import path from 'node:path';

process.env.DELEGATION_ENABLED = 'true';
const registry = await import('../../src/eeRegistry.js') as Record<string, unknown> & typeof import('../../src/eeRegistry.js');
const termination = await import('../../src/services/traefik/dispatcherTls/termination.js') as Record<string, unknown>;
const SRC = path.resolve('src');
const tsFiles = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? tsFiles(path.join(dir, e.name)) : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : []));

describe('the cert broker is removed (R3, D2)', () => {
  it('the delegation module loads (RBAC intact) but registers no broker hook, route nor background', async () => {
    const mod = await registry.loadEeModule('delegation');
    expect(mod).not.toBeNull();
    expect(registry.delegationHooks()).toMatchObject({ gate: expect.any(Function), grantedInstances: expect.any(Function) }); // the RBAC
    expect([mod!.publicRoutes, mod!.startBackground, (mod as Record<string, unknown>).certBroker]).toEqual([undefined, undefined, undefined]);
  });

  it('lot D2: the core seam is gone — no accessor, no predicate, no resolver name', () => {
    expect([registry.certBrokerHooks, registry.registerCertBrokerHooks]).toEqual([undefined, undefined]);
    expect([termination.brokerAvailable, termination.usesBroker, termination.BROKER_RESOLVER]).toEqual([undefined, undefined, undefined]);
    const named = tsFiles(SRC).filter((f) => /certBrokerHooks|brokerAvailable|usesBroker|BROKER_RESOLVER|brokerSecretHash|brokerEndpoint|purgeConsumerOrphans|buildBrokerTxt|brokerDelegationTarget/.test(fs.readFileSync(f, 'utf8')));
    expect(named.map((f) => path.relative(SRC, f))).toEqual([]);
  });

  it('its code is gone', () => {
    expect(existsSync(new URL('../../src/ee/delegation/certBroker', import.meta.url))).toBe(false);
    expect(existsSync(new URL('../../src/services/traefik/dispatcherTls/identityLabel.ts', import.meta.url))).toBe(false);
  });
});
