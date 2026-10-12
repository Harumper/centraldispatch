// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot 2 (night) — the CA beside cd-certs: which one from the ACME directory (Let's Encrypt production / staging, a private CA by its host). */
import '../../i18n';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReactFlowProvider } from 'reactflow';
import type { NodeProps } from 'reactflow';
import CaNode from './CaNode';
import { caKind } from '../../lib/caKind';

const renderCa = (directory: string | null) => render(<ReactFlowProvider><CaNode {...({ id: 'cert-ca', data: { directory }, selected: false, type: 'caNode', isConnectable: false, xPos: 0, yPos: 0, zIndex: 0, dragging: false } as NodeProps<{ directory: string | null }>)} /></ReactFlowProvider>);

describe('the CA node (lot 2)', () => {
  it('names the CA from the directory', () => {
    expect([caKind('https://acme-v02.api.letsencrypt.org/directory'), caKind('https://acme-staging-v02.api.letsencrypt.org/directory'), caKind('https://pebble:14000/dir'), caKind(null)]).toEqual(['production', 'staging', 'other', 'unknown']);
  });
  it('renders Let\'s Encrypt (staging said), a private CA with its host, and how it is reached (outgoing ACME, DNS-01)', () => {
    const { unmount } = renderCa('https://acme-staging-v02.api.letsencrypt.org/directory');
    expect(screen.getByTestId('ca-node')).toHaveTextContent("Let's Encrypt (staging)");
    expect(screen.getByTestId('ca-node')).toHaveTextContent('Outgoing ACME');
    unmount();
    renderCa('https://pebble:14000/dir');
    expect(screen.getByTestId('ca-node')).toHaveTextContent('ACME certificate authority');
    expect(screen.getByTestId('ca-node')).toHaveTextContent('pebble:14000');
  });
});
