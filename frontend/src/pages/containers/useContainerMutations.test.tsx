// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The instance update used to fail silently (no onError): a 400 "Invalid
 * request body" left the form open with no feedback. Every mutation of the
 * hook must now surface the backend message as a toast.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), loading: vi.fn(() => 't1') }));
vi.mock('react-hot-toast', () => ({ default: toast }));
const traefikApi = vi.hoisted(() => ({ updateInstance: vi.fn(), createInstance: vi.fn(), deleteInstance: vi.fn() }));
vi.mock('../../services/api', () => ({ traefikApi }));

import useContainerMutations from './useContainerMutations';

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>{children}</QueryClientProvider>
);

describe('useContainerMutations.updateMutation', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('shows the backend error message when the update is rejected', async () => {
    traefikApi.updateInstance.mockRejectedValue({ response: { status: 400, data: { error: 'Invalid request body: httpPort' } } });
    const onClose = vi.fn();
    const { result } = renderHook(() => useContainerMutations(onClose), { wrapper });
    result.current.updateMutation.mutate({ id: 'i1', data: { httpPort: 'x' } });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Invalid request body: httpPort'));
    expect(onClose).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('falls back to a generic message when the failure carries no body', async () => {
    traefikApi.updateInstance.mockRejectedValue(new Error('Network Error'));
    const { result } = renderHook(() => useContainerMutations(() => {}), { wrapper });
    result.current.updateMutation.mutate({ id: 'i1', data: {} });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('containers:toasts.updateFailed'));
  });

  it('still closes the modal and toasts on success', async () => {
    traefikApi.updateInstance.mockResolvedValue({ data: {} });
    const onClose = vi.fn();
    const { result } = renderHook(() => useContainerMutations(onClose), { wrapper });
    result.current.updateMutation.mutate({ id: 'i1', data: {} });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith('containers:toasts.updated');
  });
});
