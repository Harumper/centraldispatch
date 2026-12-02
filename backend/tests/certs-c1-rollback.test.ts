// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C1 — rollback without a certificate gap. `certsMaster disable` sets TRAEFIK_ACME, but the
 * running Master was created WITHOUT resolvers (files mode): until it is recreated it can only serve
 * CD's files. The mode IN EFFECT is read from the running container's label, so tls.yml (and the
 * `tls: {}` routers) stay until the recreate; afterwards (label TRAEFIK_ACME, or no container) they go.
 */
import { describe, it, expect, jest, beforeAll, afterAll } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const labels = new Map<string, Record<string, string>>();
let noDocker = false; // lot CM: the cert-manager has no Docker access
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-c1-rollback-'));
process.env.CERTS_DIR = path.join(base, 'certs');
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({
  docker: {}, TRAEFIK_IMAGE: 'traefik:test', CONFIG_BASE_PATH: base, HOST_CONFIG_PATH: base, HOST_CERTS_PATH: base, LEGACY_FLAT_NETWORK: 'traefik_network',
  controlNetworkName: (n: string) => `cd-ctrl-${n}`, isExternal: () => false, ensureControlNetwork: async () => {}, connectContainerToNetwork: async () => {},
  disconnectContainerFromNetwork: async () => {}, removeNetworkIfExists: async () => {}, listNetworkContainerNames: async () => [],
  findContainerByName: async (name: string) => { if (noDocker) throw new Error('connect ENOENT /var/run/docker.sock'); return labels.has(name) ? { Labels: labels.get(name) } : null; },
}));
const { inEffect, syncMasterTlsFile, tlsSourceInEffect, TLS_SOURCE_MARKER } = await import('../src/services/certSocle/master/masterTls.js');
const { TLS_SOURCE_LABEL } = await import('../src/services/traefik/acmeEmitter.js');

const ACME = { masterTlsSource: 'TRAEFIK_ACME' };
const dynDir = (name: string) => { const d = path.join(base, name, 'dynamic'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'tls.yml'), 'tls: {}'); return d; };

beforeAll(() => {
  labels.set('traefik-old', { [TLS_SOURCE_LABEL]: 'CD_FILES' });
  labels.set('traefik-new', { [TLS_SOURCE_LABEL]: 'TRAEFIK_ACME' });
});
afterAll(() => fs.rmSync(base, { recursive: true, force: true }));

describe('lot C1 — the TLS source in effect follows the running Master', () => {
  it('configured TRAEFIK_ACME, Master still created in files mode → CD_FILES in effect', async () => {
    expect(await inEffect('traefik-old', ACME)).toEqual({ masterTlsSource: 'CD_FILES' });
    expect(await inEffect('traefik-old', null)).toEqual({ masterTlsSource: 'CD_FILES' });
  });
  it('recreated (label TRAEFIK_ACME), or no container → the configured mode', async () => {
    expect(await inEffect('traefik-new', ACME)).toBe(ACME);
    expect(await inEffect('traefik-none', ACME)).toBe(ACME);
  });
  it('tls.yml is removed only once the Master no longer serves files', async () => {
    const recreated = dynDir('traefik-new');
    await syncMasterTlsFile(recreated, ACME);
    expect(fs.existsSync(path.join(recreated, 'tls.yml'))).toBe(false);
    labels.set('traefik-old', { [TLS_SOURCE_LABEL]: 'TRAEFIK_ACME' }); // same Master, after the recreate
    const after = dynDir('traefik-old');
    await syncMasterTlsFile(after, ACME);
    expect(fs.existsSync(path.join(after, 'tls.yml'))).toBe(false);
  });
  it('lot CM — without Docker (the cert-manager), the marker written at creation decides; no marker → unknown → nothing removed', async () => {
    noDocker = true;
    try {
      const old = dynDir('traefik-marked');
      fs.writeFileSync(path.join(base, 'traefik-marked', TLS_SOURCE_MARKER), 'CD_FILES\n');
      expect(await tlsSourceInEffect('traefik-marked')).toBe('CD_FILES');
      fs.writeFileSync(path.join(base, 'traefik-marked', TLS_SOURCE_MARKER), 'TRAEFIK_ACME\n'); // recreated
      await syncMasterTlsFile(old, ACME);
      expect(fs.existsSync(path.join(old, 'tls.yml'))).toBe(false);
      const legacy = dynDir('traefik-legacy'); // created before the label and the marker
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      expect(await tlsSourceInEffect('traefik-legacy')).toBeNull();
      await syncMasterTlsFile(legacy, ACME);
      expect(fs.existsSync(path.join(legacy, 'tls.yml'))).toBe(true);
      warn.mockRestore();
    } finally { noDocker = false; }
  });
});
