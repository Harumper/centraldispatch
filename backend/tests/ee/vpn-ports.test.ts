// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * VPN ports are infra (.env): VPN_LISTEN_PORT is what the CD node listens on (config.yml),
 * VPN_PUBLIC_PORT (default = listen) is what the machines dial — a router may remap it.
 * The enrolled endpoint is DERIVED (public host + public port), never a typed port.
 */
import { describe, it, expect, afterEach } from '@jest/globals';
import yaml from 'js-yaml';

const { listenPort, publicPort } = await import('../../src/ee/vpn/vpnConstants.js');
const { buildCdNodeConfig } = await import('../../src/ee/vpn/nebulaConfig.js');
const listenOf = () => (yaml.load(buildCdNodeConfig()) as { listen: { port: number } }).listen.port;
afterEach(() => { delete process.env.VPN_LISTEN_PORT; delete process.env.VPN_PUBLIC_PORT; });

describe('VPN ports from the .env', () => {
  it('defaults: listen 4242 written into the CD node config, public = listen', () => {
    expect([listenPort(), publicPort(), listenOf()]).toEqual([4242, 4242, 4242]);
  });
  it('VPN_LISTEN_PORT=4245 → the lighthouse listens on 4245, and the machines dial 4245', () => {
    process.env.VPN_LISTEN_PORT = '4245';
    expect([listenOf(), publicPort()]).toEqual([4245, 4245]);
  });
  it('router remap: VPN_PUBLIC_PORT=443 → machines dial 443, the lighthouse still listens on VPN_LISTEN_PORT', () => {
    process.env.VPN_LISTEN_PORT = '4245'; process.env.VPN_PUBLIC_PORT = '443';
    expect([listenOf(), publicPort()]).toEqual([4245, 443]);
  });
  it('an invalid value falls back to the default (and says so) — never NaN in the config', () => {
    process.env.VPN_LISTEN_PORT = '70000'; process.env.VPN_PUBLIC_PORT = 'abc';
    expect([listenPort(), publicPort()]).toEqual([4242, 4242]);
  });
});
