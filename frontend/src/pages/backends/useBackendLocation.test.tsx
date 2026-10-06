// SPDX-License-Identifier: AGPL-3.0-or-later
/** VPN L3 — location badge: « VPN · machine » for off-LAN backends; « LAN » only when the module is on. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import i18n from '../../i18n';
import { useBackendLocation } from './useBackendLocation';

const features = vi.hoisted(() => ({ vpn: true }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: features.vpn }) }));
beforeEach(async () => { await i18n.changeLanguage('fr'); });

describe('useBackendLocation', () => {
  it('off-LAN backend → « VPN · <machine> », even with the module off', () => {
    expect(renderHook(() => useBackendLocation({ meshNodeId: 'm1', meshNode: { id: 'm1', name: 'site-b' } })).result.current?.label).toBe('VPN · site-b');
    features.vpn = false;
    expect(renderHook(() => useBackendLocation({ meshNodeId: 'm1', meshNode: { id: 'm1', name: 'site-b' } })).result.current?.label).toBe('VPN · site-b');
  });
  it('LAN backend → « LAN » with the module on, nothing with it off', () => {
    features.vpn = true;
    expect(renderHook(() => useBackendLocation({ meshNodeId: null })).result.current?.label).toBe('LAN');
    features.vpn = false;
    expect(renderHook(() => useBackendLocation({ meshNodeId: null })).result.current).toBeNull();
  });
});
