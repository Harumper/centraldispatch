// SPDX-License-Identifier: AGPL-3.0-or-later
/** VPN F2 — « Check » on a remote backend follows the module route the core returns (no module import). */
import { describe, it, expect, vi } from 'vitest';

const http = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('./httpClient', () => ({ default: { post: http.post, get: vi.fn(), put: vi.fn(), delete: vi.fn(), patch: vi.fn() } }));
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
