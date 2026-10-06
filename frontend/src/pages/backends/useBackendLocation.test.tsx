// SPDX-License-Identifier: AGPL-3.0-or-later
/** VPN F2 — location badge: « VPN · <state> » for a remote backend; « LAN » only when the module is on. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import i18n from '../../i18n';
import { useBackendLocation } from './useBackendLocation';

const features = vi.hoisted(() => ({ vpn: true }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: features.vpn }) }));
beforeEach(async () => { await i18n.changeLanguage('fr'); features.vpn = true; });
const remote = (status: 'PENDING' | 'ACTIVE' | 'REVOKED') => ({ meshNodeId: 'm1', meshNode: { id: 'm1', name: 'site-b', status } });

describe('useBackendLocation', () => {
  it('remote backend → « VPN · état » (never the machine name), module on or off', () => {
    expect(renderHook(() => useBackendLocation(remote('PENDING'))).result.current?.label).toBe('VPN · en attente');
    expect(renderHook(() => useBackendLocation(remote('ACTIVE'))).result.current?.label).toBe('VPN · connecté');
    features.vpn = false;
    expect(renderHook(() => useBackendLocation(remote('REVOKED'))).result.current?.label).toBe('VPN · accès coupé');
  });
  it('local backend → « LAN » with the module on, nothing with it off', () => {
    expect(renderHook(() => useBackendLocation({ meshNodeId: null })).result.current?.label).toBe('LAN');
    features.vpn = false;
    expect(renderHook(() => useBackendLocation({ meshNodeId: null })).result.current).toBeNull();
  });
});
