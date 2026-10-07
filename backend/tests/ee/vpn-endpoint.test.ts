// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * VPN E1 — dedicated vpn.<zone> endpoint suggestion (this server's zone, never a DynHost of
 * another domain) and the resolution check (public IP, Cloudflare proxy, private, unresolved).
 */
import { describe, it, expect, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const { pickServerZone } = await import('../../src/ee/vpn/endpointZone.js');
const { checkEndpoint, isCloudflareIp } = await import('../../src/ee/vpn/endpointCheck.js');

describe('pickServerZone', () => {
  // The real case: the DynHost belonged to another domain (other-domain.example), the server is on cd-domain.example.
  const domains = ['other-domain.example', 'cd-domain.example', 'lab.cd-domain.example'];
  it('the host the UI is reached with wins (matched against the known zones, apex-most)', () => {
    expect(pickServerZone({ hosts: ['cd.cd-domain.example'], domains, hubZone: null })).toMatchObject({ zone: 'cd-domain.example', source: 'host' });
    expect(pickServerZone({ hosts: ['x.lab.cd-domain.example'], domains, hubZone: null })?.zone).toBe('cd-domain.example');
  });
  it('reached by IP / localhost → the ACME hub zone, folded to its known parent domain', () => {
    expect(pickServerZone({ hosts: ['192.168.1.10', 'localhost'], domains, hubZone: 'hub.cd-domain.example' })).toMatchObject({ zone: 'cd-domain.example', source: 'hub' });
    expect(pickServerZone({ hosts: [], domains: [], hubZone: 'cd-domain.example' })).toMatchObject({ zone: 'cd-domain.example', source: 'hub' });
  });
  it('no host, no hub → the Master domains (apex-most, then oldest), with the others as alternatives', () => {
    const r = pickServerZone({ hosts: [null], domains: ['lab.cd-domain.example', 'cd-domain.example'], hubZone: null });
    expect(r).toMatchObject({ zone: 'cd-domain.example', source: 'master' });
    expect(r?.alternatives).toEqual(['cd-domain.example', 'lab.cd-domain.example']);
  });
  it('nothing known → no suggestion (never a made-up zone)', () => {
    expect(pickServerZone({ hosts: ['cd.example'], domains: [], hubZone: null })).toBeNull();
  });
});

describe('checkEndpoint', () => {
  const deps = (ips: string[], pub: string | null = '203.0.113.10') => ({ resolve4: async () => ips, publicIp: async () => pub });
  it('resolves to the public IP → ok', async () => {
    expect(await checkEndpoint('vpn.cd-domain.example', deps(['203.0.113.10']))).toEqual({ host: 'vpn.cd-domain.example', port: 4242, resolved: ['203.0.113.10'], publicIp: '203.0.113.10', proxy: null, verdict: 'ok' });
  });
  it('another IP → mismatch', async () => {
    expect((await checkEndpoint('vpn.cd-domain.example', deps(['198.51.100.7']))).verdict).toBe('mismatch');
  });
  it('a Cloudflare-proxied name → proxied (UDP will not pass), before even asking the public IP', async () => {
    const publicIp = jest.fn(async () => '203.0.113.10');
    const r = await checkEndpoint('app.cd-domain.example', { resolve4: async () => ['104.21.3.4'], publicIp });
    expect(r).toMatchObject({ verdict: 'proxied', proxy: 'cloudflare' });
    expect(publicIp).not.toHaveBeenCalled();
  });
  it('NXDOMAIN → unresolved; a LAN address → private; public IP unknown → unknownPublicIp; IP literal compared directly', async () => {
    expect((await checkEndpoint('vpn.nowhere.example', { resolve4: async () => { throw new Error('ENOTFOUND'); }, publicIp: async () => 'x' })).verdict).toBe('unresolved');
    expect((await checkEndpoint('vpn.cd-domain.example', deps(['192.168.1.20']))).verdict).toBe('private');
    expect((await checkEndpoint('vpn.cd-domain.example', deps(['203.0.113.10'], null))).verdict).toBe('unknownPublicIp');
    expect((await checkEndpoint('203.0.113.10', deps([]))).verdict).toBe('ok');
  });
  it('Cloudflare ranges', () => {
    expect(['104.16.0.1', '172.67.1.1', '188.114.97.3'].every(isCloudflareIp)).toBe(true);
    expect(['203.0.113.10', '8.8.8.8', '10.0.0.1'].some(isCloudflareIp)).toBe(false);
  });
});

describe('routes', () => {
  it('GET passes the request host as the zone hint; POST /endpoint-check is strict', async () => {
    const getView = jest.fn(async () => ({}));
    jest.unstable_mockModule('../../src/ee/vpn/vpnService.js', () => ({ default: { getView, save: async () => ({}), preflight: async () => ({}), reload: async () => ({}) }, VpnSaveError: class extends Error {} }));
    jest.unstable_mockModule('../../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next() }));
    jest.unstable_mockModule('../../src/ee/vpn/endpointCheck.js', () => ({ checkEndpoint: async (h: string) => ({ host: h, verdict: 'ok' }) }));
    const routes = (await import('../../src/ee/vpn/vpnRoutes.js')).default;
    const app = express(); app.use(express.json()); app.use('/vpn', routes);
    await request(app).get('/vpn').set('Host', 'cd.cd-domain.example').expect(200);
    expect(getView).toHaveBeenCalledWith('cd.cd-domain.example');
    expect((await request(app).post('/vpn/endpoint-check').send({ host: 'vpn.cd-domain.example' }).expect(200)).body.verdict).toBe('ok');
    await request(app).post('/vpn/endpoint-check').send({ host: 'vpn.cd-domain.example:4242' }).expect(400); // name only
    await request(app).post('/vpn/endpoint-check').send({ host: 'a.b', extra: 1 }).expect(400);
  });
});
