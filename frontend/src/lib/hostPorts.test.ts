// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest';
import { takenHostPorts, type HostPortUse } from './hostPorts';

const uses: HostPortUse[] = [
  { port: 80, proto: 'tcp', container: 'other-proxy', instance: null },
  { port: 443, proto: 'tcp', container: 'traefik-edge', instance: 'edge' },
  { port: 8080, proto: 'udp', container: 'udp-thing', instance: null },
];

describe('takenHostPorts', () => {
  it('keeps the TCP uses of the requested ports, form strings included', () => {
    expect(takenHostPorts(uses, ['80', 443]).map((u) => u.container)).toEqual(['other-proxy', 'traefik-edge']);
  });
  it('free ports, empty or invalid values → nothing (no false positive)', () => {
    expect(takenHostPorts(uses, [8081, 8443])).toEqual([]);
    expect(takenHostPorts(uses, ['', null, undefined, 'abc', 0])).toEqual([]);
  });
  it('a UDP use never blocks a TCP port of the form', () => {
    expect(takenHostPorts(uses, [8080])).toEqual([]);
  });
});
