// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Containment lot E2 — the Docker guard is TRANSPARENT: the real dockerode client, pointed at the guard, against a fake
 * Docker upstream — JSON calls, a create whose body arrives byte-identical, a streamed `logs follow`, a hijacked exec
 * (raw TCP both ways). Audit mode journals a call outside the allowlist and still forwards it; enforce answers 403.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import Docker from 'dockerode';
import { createGuard, type GuardMode } from '../src/dockerGuard/proxy.js';
import { endpointPolicy } from '../src/dockerGuard/policy.js';
import { classify } from '../src/dockerGuard/endpoints.js';

const seen: Array<{ method: string; url: string; body: string }> = [];
const upstream = http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => { body += c; });
  req.on('end', () => {
    seen.push({ method: req.method!, url: req.url!, body });
    if (req.url!.includes('/containers/json')) { res.writeHead(200, { 'Content-Type': 'application/json' }).end('[{"Id":"abc","Names":["/x"]}]'); return; }
    if (req.url!.includes('/containers/create')) { res.writeHead(201, { 'Content-Type': 'application/json' }).end(JSON.stringify({ Id: 'new1', Warnings: [] })); return; }
    if (req.url!.includes('/logs')) { // a streamed, chunked answer that arrives over time
      res.writeHead(200, { 'Content-Type': 'application/vnd.docker.raw-stream' });
      res.write('line-1\n'); setTimeout(() => { res.write('line-2\n'); res.end(); }, 50); return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}');
  });
});
const hijacked: Array<{ destroy: () => void }> = [];
upstream.on('upgrade', (req, socket) => { // exec start, hijacked: echo what the client writes
  hijacked.push(socket);
  seen.push({ method: req.method!, url: req.url!, body: '' });
  socket.write('HTTP/1.1 101 UPGRADED\r\nContent-Type: application/vnd.docker.raw-stream\r\nConnection: Upgrade\r\nUpgrade: tcp\r\n\r\n');
  socket.on('data', (d) => socket.write(Buffer.concat([Buffer.from('echo:'), d])));
});

const logs: Array<Record<string, unknown>> = [];
const guards: http.Server[] = [];
async function guardOn(mode: GuardMode): Promise<Docker> {
  const up = upstream.address() as AddressInfo;
  const g = createGuard({ upstream: { host: '127.0.0.1', port: up.port }, mode, policy: endpointPolicy, log: (l) => logs.push(l) });
  await new Promise<void>((r) => g.listen(0, '127.0.0.1', r)); guards.push(g);
  return new Docker({ host: '127.0.0.1', port: (g.address() as AddressInfo).port, protocol: 'http' });
}

beforeAll(async () => { await new Promise<void>((r) => upstream.listen(0, '127.0.0.1', r)); });
afterAll(async () => { for (const h of hijacked) h.destroy(); for (const g of guards) { g.closeAllConnections(); g.close(); } upstream.closeAllConnections(); upstream.close(); });

describe('Docker guard — transparent relay (real dockerode client)', () => {
  it('a JSON call comes back as Docker sent it', async () => {
    const d = await guardOn('audit');
    expect(await d.listContainers({ all: true })).toEqual([{ Id: 'abc', Names: ['/x'] }]);
  });
  it('a create reaches Docker with a byte-identical body, and is journalled (a mutating call)', async () => {
    const d = await guardOn('audit');
    const spec = { name: 'traefik-x', Image: 'traefik:v3', User: '2000:2000', HostConfig: { CapDrop: ['ALL'], CapAdd: ['NET_BIND_SERVICE'] } };
    logs.length = 0;
    await d.createContainer(spec);
    const sent = seen.filter((s) => s.url.includes('/containers/create')).pop()!;
    expect(sent.url).toContain(`name=${spec.name}`);
    expect(JSON.parse(sent.body)).toEqual(spec); // exactly what dockerode sent
    expect(logs).toEqual([expect.objectContaining({ decision: 'allow', endpoint: 'containers.create', method: 'POST' })]);
  });
  it('a streamed answer (logs follow) arrives chunk by chunk, complete', async () => {
    const d = await guardOn('audit');
    const stream = (await d.getContainer('abc').logs({ follow: true, stdout: true })) as unknown as NodeJS.ReadableStream;
    let out = ''; for await (const c of stream) out += c.toString();
    expect(out).toBe('line-1\nline-2\n');
  });
  it('a hijacked exec (Upgrade: tcp) is spliced both ways', async () => {
    const d = await guardOn('audit');
    const s = (await d.getExec('e1').start({ hijack: true, stdin: true })) as unknown as NodeJS.ReadWriteStream;
    const got = new Promise<string>((r) => s.once('data', (b: Buffer) => r(b.toString())));
    s.write('ping');
    expect(await got).toBe('echo:ping');
    (s as unknown as { destroy: () => void }).destroy();
  });
  it('audit: a call outside the allowlist (PUT archive) is journalled would-deny AND still forwarded', async () => {
    const d = await guardOn('audit');
    logs.length = 0; const before = seen.length;
    await d.getContainer('abc').putArchive(Buffer.from('tar'), { path: '/' });
    expect(seen.length).toBe(before + 1);
    expect(logs[0]).toMatchObject({ mode: 'audit', decision: 'would-deny', method: 'PUT', path: '/containers/abc/archive', endpoint: null });
  });
  it('enforce: the same call is answered 403 and never reaches Docker', async () => {
    const d = await guardOn('enforce');
    logs.length = 0; const before = seen.length;
    await expect(d.getContainer('abc').putArchive(Buffer.from('tar'), { path: '/' })).rejects.toMatchObject({ statusCode: 403 });
    expect(seen.length).toBe(before);
    expect(logs[0]).toMatchObject({ mode: 'enforce', decision: 'denied' });
  });
});

describe('endpoint allowlist (as dockerode / the API call them)', () => {
  it.each([
    ['GET', '/v1.47/containers/json?all=1', 'containers.list'], ['POST', '/v1.47/containers/create?name=x', 'containers.create'],
    ['POST', '/v1.47/containers/abc/exec', 'containers.exec'], ['POST', '/v1.47/exec/e1/start', 'exec.start'],
    ['GET', '/v1.47/images/ghcr.io/harumper/centraldispatch/api@sha256:00/json', 'images.inspect'], ['POST', '/v1.47/images/create?fromImage=traefik', 'images.pull'],
    ['POST', '/v1.47/networks/cd-ctrl-x/connect', 'networks.connect'], ['DELETE', '/v1.47/containers/abc?force=true', 'containers.remove'],
    ['HEAD', '/_ping', 'ping'], ['GET', '/info', 'info'],
  ])('%s %s → %s', (m, u, e) => { expect(classify(m, u).endpoint).toBe(e); });
  it.each([
    ['PUT', '/v1.47/containers/abc/archive'], ['GET', '/v1.47/containers/abc/archive'], ['POST', '/v1.47/containers/abc/update'],
    ['POST', '/v1.47/commit?container=abc'], ['POST', '/v1.47/containers/abc/attach'], ['GET', '/v1.47/containers/abc/export'],
    ['POST', '/v1.47/build'], ['POST', '/v1.47/volumes/create'], ['POST', '/v1.47/swarm/init'], ['GET', '/v1.47/containers/../../etc'],
  ])('%s %s → refused', (m, u) => { expect(classify(m, u).endpoint).toBeNull(); });
});
