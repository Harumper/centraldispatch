// SPDX-License-Identifier: AGPL-3.0-or-later
/** VPN — « Check » and « Delete » on a remote backend follow the module route the core returns (no module import). */
import { describe, it, expect, vi } from 'vitest';

const http = vi.hoisted(() => ({ post: vi.fn(), delete: vi.fn() }));
vi.mock('./httpClient', () => ({ default: { post: http.post, get: vi.fn(), put: vi.fn(), delete: http.delete, patch: vi.fn() } }));
const { backendApi } = await import('./api');

describe('backendApi.check', () => {
  it('LAN backend: the core check answers', async () => {
    http.post.mockResolvedValueOnce({ data: { id: 'lan' } });
    expect((await backendApi.check('lan')).data).toEqual({ id: 'lan' });
    expect(http.post).toHaveBeenLastCalledWith('/backends/lan/check');
  });
  it('remote backend: 409 REMOTE_BACKEND → follows the returned module route', async () => {
    http.post.mockRejectedValueOnce({ response: { status: 409, data: { code: 'REMOTE_BACKEND', route: '/api/vpn/backends/b1/check' } } })
      .mockResolvedValueOnce({ data: { state: 'ACTIVE' } });
    expect((await backendApi.check('b1')).data).toEqual({ state: 'ACTIVE' });
    expect(http.post).toHaveBeenLastCalledWith('/vpn/backends/b1/check');
  });
  it('any other error is rethrown', async () => {
    http.post.mockRejectedValueOnce({ response: { status: 500 } });
    await expect(backendApi.check('x')).rejects.toEqual({ response: { status: 500 } });
  });
});

describe('backendApi.delete (same pattern)', () => {
  it('LAN backend: the core delete answers', async () => {
    http.delete.mockResolvedValueOnce({ data: { message: 'deleted' } });
    expect((await backendApi.delete('lan')).data).toEqual({ message: 'deleted' });
    expect(http.delete).toHaveBeenLastCalledWith('/backends/lan');
  });
  it('remote backend: 409 REMOTE_BACKEND → DELETE on the module route (revoke + delete), its answer comes back', async () => {
    http.delete.mockRejectedValueOnce({ response: { status: 409, data: { code: 'REMOTE_BACKEND', route: '/api/vpn/backends/b1' } } })
      .mockResolvedValueOnce({ data: { message: 'Remote backend deleted', uninstallCommands: ['x'] } });
    expect((await backendApi.delete('b1')).data).toEqual({ message: 'Remote backend deleted', uninstallCommands: ['x'] });
    expect(http.delete).toHaveBeenLastCalledWith('/vpn/backends/b1');
  });
  it('a refusal (services attached) is rethrown as is', async () => {
    const refusal = { response: { status: 409, data: { code: 'HAS_SERVICES' } } };
    http.delete.mockRejectedValueOnce(refusal);
    await expect(backendApi.delete('x')).rejects.toBe(refusal);
  });
});
