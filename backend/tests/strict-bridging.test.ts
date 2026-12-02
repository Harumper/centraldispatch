// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 3 — real strict bridging:
 *  - the generator emits a NAMED transport per service (serverName decoupled from the host + the trust anchor
 *    INLINE), keeps the shared insecure transport beside it, and changes nothing when nothing is configured;
 *  - a trust anchor is a certificate only (a key is refused), a CA must be a CA, the same certificate is one anchor;
 *  - the strict verification is probe-checked BEFORE it is written: a backend that fails it is refused (409)
 *    unless confirmed, an unreachable one is applied with a warning, skip-verify on is refused.
 */
import { describe, it, expect, jest, beforeAll, afterAll, beforeEach } from '@jest/globals';
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

type Row = Record<string, any>;
const db = { service: null as Row | null, anchors: new Map<string, Row>(), updateMany: [] as Row[], created: [] as Row[], serviceUpdates: [] as Row[], transactions: 0 };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  service: { findUnique: async () => db.service, update: async (a: Row) => { db.serviceUpdates.push(a); return {}; } },
  $transaction: async (ops: Promise<unknown>[]) => { db.transactions++; return Promise.all(ops); },
  trustAnchor: {
    findUnique: async (a: { where: { id?: string; fingerprint?: string } }) => (a.where.id ? db.anchors.get(a.where.id) ?? null : [...db.anchors.values()].find((x) => x.fingerprint === a.where.fingerprint) ?? null),
    create: async (a: { data: Row }) => { const r = { id: `a${db.anchors.size + 1}`, ...a.data }; db.anchors.set(r.id, r); db.created.push(r); return r; },
  },
  serviceBackend: { updateMany: async (a: Row) => { db.updateMany.push(a); return { count: 1 }; } },
} }));

const { generateDynamicConfig, INSECURE_TRANSPORT_NAME } = await import('../src/services/traefik/dynamicConfigGenerator.js');
const { verifyTransport, verifyTransportName } = await import('../src/services/traefik/backendVerify.js');
const { parseAnchorPem, createAnchor } = await import('../src/services/trustAnchors/trustAnchorService.js');
const { applyStrictVerification } = await import('../src/services/backendProbe/strictVerify.js');

const dir = mkdtempSync(path.join(tmpdir(), 'strict-'));
const ossl = (...a: string[]) => execFileSync('openssl', a, { cwd: dir, stdio: 'pipe' });
const pem = (f: string) => readFileSync(path.join(dir, f), 'utf8');
beforeAll(() => {
  ossl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.crt', '-days', '2', '-subj', '/CN=Strict CA');
  ossl('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'leaf.key', '-out', 'leaf.csr', '-subj', '/CN=app.internal');
  writeFileSync(path.join(dir, 'ext.cnf'), 'subjectAltName=DNS:app.internal\nbasicConstraints=CA:FALSE\n');
  ossl('x509', '-req', '-in', 'leaf.csr', '-CA', 'ca.crt', '-CAkey', 'ca.key', '-CAcreateserial', '-out', 'leaf.crt', '-days', '2', '-extfile', 'ext.cnf');
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const svc = (over: Record<string, unknown>) => ({
  id: 'svc-1111', lbStrategy: 'ROUND_ROBIN', lbPassHostHeader: true, lbStickySessions: false, lbCookieName: null,
  lbHealthCheck: true, lbHealthPath: null, lbHealthInterval: '10s', lbHealthTimeout: '3s', healthCheckMethod: 'TCP', insecureSkipVerify: false, ...over,
});
const route = (id: string, name: string, service: unknown) => ({
  id, name, type: 'HTTP', subdomain: name, pathPrefix: null, serviceUrl: '', tlsEnabled: true, certResolver: 'letsencrypt', priority: 0, stripPrefix: false,
  passHostHeader: true, websocket: false, responseTimeout: 0, middlewares: [], customHeaders: null, ipWhitelist: [], basicAuth: null, service,
});
const be = (host: string, protocol: string, over: Row = {}) => ({ port: 8443, protocol, weight: null, backend: { host }, ...over });
function generate(routes: unknown[]) {
  const instance = {
    role: 'DISPATCHER', parentId: 'master-id', children: [],
    entryPoints: [{ name: 'web', port: 80, transport: 'TCP', routingMode: 'HTTP' }, { name: 'websecure', port: 443, transport: 'TCP', routingMode: 'HTTPS' }],
    domains: [{ name: 'lab.example.test', certificateType: 'LETSENCRYPT', wwwRedirect: null, forceHttps: true, wildcardSans: [], localCertificate: null, routes }],
  };
  return (generateDynamicConfig(instance as never, { globalSettings: null }) as { http: Row }).http;
}

describe('generator — a named strict transport per service, the anchor inline', () => {
  it('an IP backend verified against its real name + a private CA → serverName + rootCAs (PEM inline), referenced by the service', () => {
    const anchor = { pem: '-----BEGIN CERTIFICATE-----\nCA\n-----END CERTIFICATE-----\n' };
    const http = generate([route('aaaaaaaa-1', 'nas', svc({ backends: [be('10.0.0.5', 'https', { verifyServerName: 'nas.internal', verifyAnchorId: 'a1', verifyAnchor: anchor })] }))]);
    expect(http.services['service-nas-aaaaaaaa'].loadBalancer.serversTransport).toBe(verifyTransportName('svc-1111'));
    expect(http.serversTransports).toEqual({ [verifyTransportName('svc-1111')]: { serverName: 'nas.internal', rootCAs: [anchor.pem] } });
  });
  it('server name only (a public certificate reached by IP) → serverName, no rootCAs; beside a skip-verify service, both transports', () => {
    const http = generate([
      route('aaaaaaaa-1', 'app', svc({ backends: [be('10.0.0.6', 'https', { verifyServerName: 'app.example.net' })] })),
      route('bbbbbbbb-2', 'pve', svc({ id: 'svc-2222', insecureSkipVerify: true, backends: [be('10.0.0.50', 'https')] })),
    ]);
    expect(http.serversTransports).toEqual({ [verifyTransportName('svc-1111')]: { serverName: 'app.example.net' }, [INSECURE_TRANSPORT_NAME]: { insecureSkipVerify: true } });
  });
  it('nothing configured → no transport at all (the historical output, unchanged); skip-verify assumed wins over strict values', () => {
    expect(generate([route('aaaaaaaa-1', 'v', svc({ backends: [be('10.0.0.7', 'https')] }))]).serversTransports).toBeUndefined();
    expect(verifyTransport({ id: 's', insecureSkipVerify: true, backends: [{ protocol: 'https', verifyServerName: 'x.internal' }] })).toBeNull();
    expect(verifyTransport({ id: 's', backends: [{ protocol: 'http', verifyServerName: 'x.internal' }] })).toBeNull(); // http: nothing to verify
  });
});

describe('trust anchors — a certificate only', () => {
  it('a CA is accepted with its fingerprint / subject / expiry; a PEM with a private key is refused', () => {
    const r = parseAnchorPem(pem('ca.crt'), 'CA');
    expect(r).toMatchObject({ ok: true, anchor: { subject: expect.stringContaining('Strict CA'), fingerprint: expect.stringMatching(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/) } });
    expect(parseAnchorPem(pem('ca.crt') + pem('ca.key'), 'CA')).toMatchObject({ ok: false, error: expect.stringMatching(/private key/) });
    expect(parseAnchorPem('hello', 'CA')).toMatchObject({ ok: false });
  });
  it('a leaf is not a CA (refused as CA, accepted as PIN); the same certificate twice is one anchor', async () => {
    expect(parseAnchorPem(pem('leaf.crt'), 'CA')).toMatchObject({ ok: false, error: expect.stringMatching(/not a CA/) });
    expect(parseAnchorPem(pem('leaf.crt'), 'PIN').ok).toBe(true);
    const first = await createAnchor({ name: 'lab CA', kind: 'CA', pem: pem('ca.crt') });
    const again = await createAnchor({ name: 'other name', kind: 'CA', pem: pem('ca.crt') });
    expect([first.ok && first.existed, again.ok && again.existed, db.created.length]).toEqual([false, true, 1]);
  });
});

describe('strict verification — probe-checked before it is written', () => {
  const ok = { reachable: true, speaksTls: true, chainValid: true, answersClear: false, expectedName: 'x', issuer: null, notAfter: null, sans: [], verifyError: null, error: null };
  beforeEach(() => {
    db.updateMany = [];
    db.service = { insecureSkipVerify: false, backends: [{ id: 'j1', port: 8443, protocol: 'https', backend: { host: '10.0.0.5' } }, { id: 'j2', port: 80, protocol: 'http', backend: { host: '10.0.0.5' } }] };
    db.anchors.set('anc', { id: 'anc', pem: 'PEM' });
  });
  it('passes → written on the https junctions only; the probe checks THAT name and THAT anchor', async () => {
    const probe = jest.fn(async () => ok);
    expect(await applyStrictVerification('s1', { serverName: 'nas.internal', anchorId: 'anc' }, probe)).toEqual({ ok: true, applied: 1, unchecked: [] });
    expect(probe).toHaveBeenCalledWith({ host: '10.0.0.5', port: 8443, expectedName: 'nas.internal', ca: 'PEM' });
    expect(db.updateMany[0]).toEqual({ where: { id: { in: ['j1'] } }, data: { verifyServerName: 'nas.internal', verifyAnchorId: 'anc', verifyByAgent: false } }); // Part B: a person takes over from the agent
  });
  it('fails (Traefik would refuse) → 409 with the reason, nothing written; confirmed → written', async () => {
    const probe = async () => ({ ...ok, chainValid: false, verifyError: 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY' });
    const r = await applyStrictVerification('s1', { serverName: 'nas.internal', anchorId: null }, probe);
    expect(r).toMatchObject({ ok: false, status: 409, body: { code: 'STRICT_VERIFY_FAILS', failures: [{ target: '10.0.0.5:8443', reason: 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY' }] } });
    expect(db.updateMany).toHaveLength(0);
    expect((await applyStrictVerification('s1', { serverName: 'nas.internal', anchorId: null, confirm: true }, probe)).ok).toBe(true);
  });
  it('unreachable from CD → applied, listed as unchecked; skip-verify on → refused; clearing never probes', async () => {
    expect(await applyStrictVerification('s1', { serverName: 'nas.internal', anchorId: null }, async () => ({ ...ok, reachable: false, speaksTls: false, chainValid: null }))).toEqual({ ok: true, applied: 1, unchecked: ['10.0.0.5:8443'] });
    db.service!.insecureSkipVerify = true;
    expect(await applyStrictVerification('s1', { serverName: 'nas.internal', anchorId: null }, async () => ok)).toMatchObject({ ok: false, status: 409, body: { code: 'SKIP_VERIFY_ON' } });
    const probe = jest.fn(async () => ok);
    expect((await applyStrictVerification('s1', { serverName: null, anchorId: null }, probe)).ok).toBe(true);
    expect(probe).not.toHaveBeenCalled();
  });
  it('an invalid server name or an unknown anchor is refused before any probe', async () => {
    expect(await applyStrictVerification('s1', { serverName: 'bad name!', anchorId: null })).toMatchObject({ ok: false, status: 400 });
    expect(await applyStrictVerification('s1', { serverName: null, anchorId: 'nope' })).toMatchObject({ ok: false, status: 400, body: { code: 'UNKNOWN_ANCHOR' } });
  });
});

describe('brique 5-bis — skipVerifyOff: atomic, and STRICTER (the probe must confirm; no override)', () => {
  const ok = { reachable: true, speaksTls: true, chainValid: true, answersClear: false, expectedName: 'x', issuer: null, notAfter: null, sans: [], verifyError: null, error: null };
  beforeEach(() => {
    db.updateMany = []; db.serviceUpdates = []; db.transactions = 0;
    db.service = { insecureSkipVerify: true, backends: [{ id: 'j1', port: 8443, protocol: 'https', backend: { host: '10.0.0.5' } }, { id: 'j2', port: 9443, protocol: 'https', backend: { host: '10.0.0.6' } }] };
    db.anchors.set('anc', { id: 'anc', pem: 'PEM' });
  });
  const written = () => [db.serviceUpdates.length, db.updateMany.length, db.transactions];

  it('the probe confirms every junction → skip-verify off AND name + anchor set in ONE transaction', async () => {
    const probe = jest.fn(async () => ok);
    expect(await applyStrictVerification('s1', { serverName: 'nas.internal', anchorId: 'anc', skipVerifyOff: true }, probe)).toEqual({ ok: true, applied: 2, unchecked: [], skipVerifyTurnedOff: true });
    expect(probe).toHaveBeenCalledWith({ host: '10.0.0.5', port: 8443, expectedName: 'nas.internal', ca: 'PEM' });
    expect(probe).toHaveBeenCalledWith({ host: '10.0.0.6', port: 9443, expectedName: 'nas.internal', ca: 'PEM' });
    expect(written()).toEqual([1, 1, 1]);
    expect(db.serviceUpdates[0]).toEqual({ where: { id: 's1' }, data: { insecureSkipVerify: false } });
    expect(db.updateMany[0].data).toEqual({ verifyServerName: 'nas.internal', verifyAnchorId: 'anc', verifyByAgent: false });
  });

  it('the probe fails on ONE junction → 409 STRICT_VERIFY_FAILS, no override even confirmed: nothing written, skip-verify stays on', async () => {
    const probe = async (t: { host: string }) => (t.host === '10.0.0.6' ? { ...ok, chainValid: false, verifyError: 'DEPTH_ZERO_SELF_SIGNED_CERT' } : ok);
    for (const confirm of [undefined, true]) {
      expect(await applyStrictVerification('s1', { serverName: 'nas.internal', anchorId: null, skipVerifyOff: true, confirm }, probe)).toMatchObject({
        ok: false, status: 409, body: { code: 'STRICT_VERIFY_FAILS', noOverride: true, failures: [{ target: '10.0.0.6:9443', reason: 'DEPTH_ZERO_SELF_SIGNED_CERT' }] },
      });
    }
    expect(written()).toEqual([0, 0, 0]);
  });

  it('a junction unreachable → 409 SKIP_VERIFY_OFF_UNREACHABLE (never flipped on an unknown), nothing written, even confirmed', async () => {
    const probe = async (t: { host: string }) => (t.host === '10.0.0.5' ? { ...ok, reachable: false, speaksTls: false, chainValid: null, error: 'ECONNREFUSED' } : ok);
    expect(await applyStrictVerification('s1', { serverName: 'nas.internal', anchorId: null, skipVerifyOff: true, confirm: true }, probe)).toMatchObject({
      ok: false, status: 409, body: { code: 'SKIP_VERIFY_OFF_UNREACHABLE', unreachable: ['10.0.0.5:8443'] },
    });
    expect(written()).toEqual([0, 0, 0]);
  });

  it('no name nor anchor → the host on the public roots, PROBED too (never an unprobed flip)', async () => {
    const probe = jest.fn(async () => ok);
    expect((await applyStrictVerification('s1', { serverName: null, anchorId: null, skipVerifyOff: true }, probe)).ok).toBe(true);
    expect(probe).toHaveBeenCalledWith({ host: '10.0.0.5', port: 8443, expectedName: '10.0.0.5', ca: undefined });
    expect(written()).toEqual([1, 1, 1]);
  });

  it('without the flag, skip-verify on is still refused (SKIP_VERIFY_ON); with skip-verify already off the flag changes nothing — the default branch, unchanged', async () => {
    expect(await applyStrictVerification('s1', { serverName: 'nas.internal', anchorId: null }, async () => ok)).toMatchObject({ ok: false, status: 409, body: { code: 'SKIP_VERIFY_ON' } });
    db.service!.insecureSkipVerify = false;
    const unreachable = async () => ({ ...ok, reachable: false, speaksTls: false, chainValid: null });
    expect(await applyStrictVerification('s1', { serverName: 'nas.internal', anchorId: null, skipVerifyOff: true }, unreachable)).toEqual({ ok: true, applied: 2, unchecked: ['10.0.0.5:8443', '10.0.0.6:9443'] }); // unchecked, applied
    const failing = async () => ({ ...ok, chainValid: false, verifyError: 'X' });
    expect(await applyStrictVerification('s1', { serverName: 'nas.internal', anchorId: null, skipVerifyOff: true }, failing)).toMatchObject({ ok: false, body: { code: 'STRICT_VERIFY_FAILS' } });
    expect((await applyStrictVerification('s1', { serverName: 'nas.internal', anchorId: null, skipVerifyOff: true, confirm: true }, failing)).ok).toBe(true); // override kept there
    expect([db.serviceUpdates.length, db.transactions]).toEqual([0, 0]); // skip-verify never touched by the default branch
  });
});

