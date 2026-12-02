// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C2 — the handover orchestration (fakes for the database and the container ops, REAL acme.json
 * files): to the Dispatcher — recreated first when its static needs it, then nothing until it HOLDS
 * every name, then the flip (the Master regenerated first); back to the Master — nothing until the
 * Master holds it (its own acme.json, or CD's store in files mode), then the flip, Master first.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { testRoot, testLeaf } from './helpers/testChain.js';

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'c2-handover-'));
process.env.TRAEFIK_CONFIG_PATH = base;
type Row = Record<string, any>;
const db = { domains: [] as Row[], settings: { masterTlsSource: 'TRAEFIK_ACME' } as Row, stored: [] as Row[], updates: [] as Row[] };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  domain: { findMany: async () => db.domains, update: async ({ where, data }: Row) => { db.updates.push({ id: where.id, ...data }); Object.assign(db.domains.find((d) => d.id === where.id)!, data); } },
  appSettings: { findUnique: async () => db.settings },
  issuedCertificate: { findMany: async () => db.stored },
} }));
const { advanceHandovers } = await import('../src/services/traefik/dispatcherTls/handover.js');

const root = await testRoot();
async function acmeJson(container: string, names: string[]) {
  const dir = path.join(base, container, 'letsencrypt'); fs.mkdirSync(dir, { recursive: true });
  const leaf = await testLeaf(root, names);
  fs.writeFileSync(path.join(dir, 'acme-http.json'), JSON.stringify({ 'letsencrypt-http': { Certificates: [{ domain: { main: names[0] }, certificate: Buffer.from(leaf.pem).toString('base64'), key: 'x' }] } }));
}
const domain = (wish: string, active: string, over: Row = {}) => ({
  id: 'd1', name: 'lab.example.com', certMode: 'DNS_WILDCARD', dispatcherCustody: 'ISOLATED', certificateType: 'LETSENCRYPT', tlsTermination: wish, tlsTerminationActive: active, routes: [],
  traefik: { id: 'disp', role: 'DISPATCHER', parentId: 'master', containerName: 'traefik-lab', wafEnabled: false, parent: { id: 'master', containerName: 'traefik-master' } }, ...over,
});
const ops = () => {
  const calls: string[] = [];
  let needs: boolean | null = false;
  return { calls, setNeeds: (v: boolean | null) => { needs = v; }, deps: {
    regenerate: async (id: string) => { calls.push(`regenerate:${id}`); }, recreate: async (id: string) => { calls.push(`recreate:${id}`); },
    needsRecreate: async () => needs, filesMode: async () => db.settings.masterTlsSource === 'CD_FILES',
  } };
};
beforeEach(() => { db.updates = []; db.stored = []; db.settings = { masterTlsSource: 'TRAEFIK_ACME' }; fs.rmSync(path.join(base, 'traefik-lab'), { recursive: true, force: true }); fs.rmSync(path.join(base, 'traefik-master'), { recursive: true, force: true }); jest.spyOn(console, 'log').mockImplementation(() => {}); });

describe('lot C2 — to the Dispatcher', () => {
  it('recreated first when its static config needs it (its :443) — automatic, nothing flipped yet', async () => {
    db.domains = [domain('DISPATCHER', 'MASTER')];
    const o = ops(); o.setNeeds(true);
    expect((await advanceHandovers(o.deps))[0]).toMatchObject({ state: 'recreating' });
    expect([o.calls, db.updates]).toEqual([['recreate:disp'], []]);
  });
  it('an EMPTY acme.json (Traefik creates it so at start — seen on the dev bench) holds nothing: waiting, never an error', async () => {
    db.domains = [domain('DISPATCHER', 'MASTER')];
    fs.mkdirSync(path.join(base, 'traefik-lab', 'letsencrypt'), { recursive: true });
    fs.writeFileSync(path.join(base, 'traefik-lab', 'letsencrypt', 'acme-http.json'), '');
    expect((await advanceHandovers(ops().deps))[0].state).toBe('waiting-certificate');
  });
  it('then nothing until it holds EVERY name (apex + wildcard); then the flip, the Master regenerated first', async () => {
    db.domains = [domain('DISPATCHER', 'MASTER')];
    const o = ops();
    await acmeJson('traefik-lab', ['lab.example.com']); // apex only
    expect((await advanceHandovers(o.deps))[0].state).toBe('waiting-certificate');
    await acmeJson('traefik-lab', ['lab.example.com', '*.lab.example.com']);
    expect((await advanceHandovers(o.deps))[0].state).toBe('switched');
    expect([db.updates, o.calls]).toEqual([[{ id: 'd1', tlsTerminationActive: 'DISPATCHER' }], ['regenerate:master', 'regenerate:disp']]);
  });
  it('CENTRAL: held = CD\'s store covers it; not deployed / behind a WAF → no flip', async () => {
    db.domains = [domain('DISPATCHER', 'MASTER', { dispatcherCustody: 'CENTRAL' })];
    db.stored = [{ names: ['lab.example.com', '*.lab.example.com'], notAfter: new Date(Date.now() + 30 * 86_400_000), certPem: '', keyEnc: 'k', fingerprint: 'f' }];
    expect((await advanceHandovers(ops().deps))[0].state).toBe('switched');
    db.domains = [domain('DISPATCHER', 'MASTER')]; const o = ops(); o.setNeeds(null);
    expect((await advanceHandovers(o.deps))[0].state).toBe('not-deployed');
    db.domains = [domain('DISPATCHER', 'MASTER', { traefik: { ...domain('x', 'y').traefik, wafEnabled: true } })];
    expect((await advanceHandovers(ops().deps))[0].state).toBe('ineligible');
  });
});

describe('lot C2 — back to the Master', () => {
  it('the passthrough stays until the Master holds it (its acme.json); then the flip, the Master first', async () => {
    db.domains = [domain('MASTER', 'DISPATCHER')];
    const o = ops();
    expect((await advanceHandovers(o.deps))[0].state).toBe('waiting-certificate');
    await acmeJson('traefik-master', ['lab.example.com', '*.lab.example.com']);
    expect((await advanceHandovers(o.deps))[0].state).toBe('switched');
    expect([db.updates, o.calls]).toEqual([[{ id: 'd1', tlsTerminationActive: 'MASTER', dispatcherCustody: 'ISOLATED' }], ['regenerate:master', 'regenerate:disp']]); // Track 1 lot 2: custody reset on the switch back
  });
  it('files mode: held = CD\'s store (not the Master\'s acme.json)', async () => {
    db.domains = [domain('MASTER', 'DISPATCHER')]; db.settings = { masterTlsSource: 'CD_FILES' };
    await acmeJson('traefik-master', ['lab.example.com', '*.lab.example.com']);
    expect((await advanceHandovers(ops().deps))[0].state).toBe('waiting-certificate');
    db.stored = [{ names: ['*.lab.example.com', 'lab.example.com'], notAfter: new Date(Date.now() + 30 * 86_400_000), certPem: '', keyEnc: 'k', fingerprint: 'f' }];
    expect((await advanceHandovers(ops().deps))[0].state).toBe('switched');
  });
  it('no handover pending → nothing at all', async () => {
    db.domains = [domain('DISPATCHER', 'DISPATCHER')]; const o = ops();
    expect([await advanceHandovers(o.deps), o.calls]).toEqual([[], []]);
  });
});
