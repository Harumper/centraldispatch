// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Has a machine joined the VPN? The CD node is the lighthouse, so CD can only route to a
 * machine once it has handshaked. A TCP connect to its VPN address answers either way when
 * it is there: accepted (open port) or refused (RST from its kernel). A timeout means not
 * (or no longer) reachable. Its Nebula firewall accepts the CD group, so the probe passes.
 */
import net from 'net';

const PROBE_PORT = 1; // tcpmux: almost always closed → an immediate RST proves presence

export function probeMachine(ip: string, timeoutMs = 3000): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: ip, port: PROBE_PORT });
    const done = (alive: boolean) => { socket.destroy(); resolve(alive); };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', (e: NodeJS.ErrnoException) => done(e.code === 'ECONNREFUSED'));
  });
}
