// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot UI-3b — the lock sits on the node where the selected domain's TLS ends, and only there, while the layer is on. */
import '../../i18n';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import TerminationLock from './TerminationLock';
import { CertLayerContext, type CertLayer } from '../../pages/canvas/certLayer';

const layer = (over: Partial<CertLayer>): CertLayer => ({ on: true, masterTlsSource: 'CD_FILES', failing: new Set(), lock: { nodeId: 'traefik-m', kind: 'central' }, ...over });
const renderLock = (nodeId: string, l: CertLayer) => render(<CertLayerContext.Provider value={l}><TerminationLock nodeId={nodeId} /></CertLayerContext.Provider>);

describe('TerminationLock (lot UI-3b)', () => {
  it('on the terminating node: the lock and whose key', () => {
    renderLock('traefik-m', layer({}));
    expect(screen.getByTestId('termination-lock')).toHaveTextContent('CentralDispatch\'s key delivered');
  });
  it('not on another node, not with the layer off, nothing without a selection', () => {
    renderLock('traefik-d', layer({}));
    renderLock('traefik-m', layer({ on: false }));
    renderLock('traefik-m', layer({ lock: null }));
    expect(screen.queryByTestId('termination-lock')).toBeNull();
  });
});
