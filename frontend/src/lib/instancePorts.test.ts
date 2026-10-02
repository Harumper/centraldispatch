// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest';
import { instancePortLines, instancePortsSummary } from './instancePorts';
import type { EntryPoint } from '../types/models';

const ep = (name: string, port: number, routingMode: EntryPoint['routingMode']): EntryPoint => ({
  id: name, traefikId: 'i', name, port, transport: 'TCP', routingMode, tlsEnabled: routingMode === 'HTTPS',
  proxyProtocol: false, forwardedHeaders: false, readTimeoutSec: 0, writeTimeoutSec: 0, idleTimeoutSec: 0, createdAt: '', updatedAt: '',
});

describe('instancePortLines', () => {
  it('internal dispatcher without entrypoint rows → HTTP only, never the legacy httpsPort', () => {
    expect(instancePortLines({ parentId: 'master', httpPort: 80, httpsPort: 443 })).toEqual([{ kind: 'HTTP', port: 80 }]);
    expect(instancePortsSummary({ parentId: 'master', httpPort: 80, httpsPort: 443 })).toBe('80');
  });

  it('master / standalone dispatcher without rows → HTTP + HTTPS from the columns', () => {
    expect(instancePortLines({ parentId: null, httpPort: 80, httpsPort: 443 })).toEqual([
      { kind: 'HTTP', port: 80 }, { kind: 'HTTPS', port: 443 },
    ]);
    expect(instancePortsSummary({ parentId: undefined, httpPort: 8080, httpsPort: 8443 })).toBe('8080/8443');
  });

  it('with entrypoint rows → the real names and ports win, sorted by port, TCP/UDP passthrough excluded', () => {
    const lines = instancePortLines({
      parentId: null, httpPort: 80, httpsPort: 443,
      entryPoints: [ep('websecure', 443, 'HTTPS'), ep('mqtt', 1883, 'TCP_PASSTHROUGH'), ep('web', 80, 'HTTP')],
    });
    expect(lines).toEqual([{ kind: 'HTTP', port: 80, name: 'web' }, { kind: 'HTTPS', port: 443, name: 'websecure' }]);
  });

  it('an internal dispatcher with only a web row shows just that row', () => {
    expect(instancePortLines({ parentId: 'm', httpPort: 80, httpsPort: 443, entryPoints: [ep('web', 80, 'HTTP')] }))
      .toEqual([{ kind: 'HTTP', port: 80, name: 'web' }]);
  });
});
