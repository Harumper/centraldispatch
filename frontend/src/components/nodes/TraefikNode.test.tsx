// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The canvas node printed HTTP:80 / HTTPS:443 for every instance from the legacy
 * columns. An internal dispatcher has no websecure (TLS terminates at the Master).
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReactFlowProvider } from 'reactflow';
import type { NodeProps } from 'reactflow';
import TraefikNode from './TraefikNode';
import type { EntryPoint } from '../../types/models';

const drift = vi.hoisted(() => ({ current: undefined as undefined | { recreateRequired: boolean | null; reasons: string[]; detectedBy: string | null } }));
vi.mock('../../hooks/useStaticDrift', () => ({ useStaticDrift: () => drift.current }));

const ep = (name: string, port: number, routingMode: EntryPoint['routingMode']): EntryPoint => ({
  id: name, traefikId: 'i', name, port, transport: 'TCP', routingMode, tlsEnabled: routingMode === 'HTTPS',
  proxyProtocol: false, forwardedHeaders: false, readTimeoutSec: 0, writeTimeoutSec: 0, idleTimeoutSec: 0, createdAt: '', updatedAt: '',
});

type Data = Parameters<typeof TraefikNode>[0]['data'];
const base = { name: 'x', role: 'DISPATCHER', status: 'RUNNING', httpPort: 80, httpsPort: 443 } as unknown as Data;
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k} ${Object.values(o).join(' ')}` : k) }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const props = (data: Partial<Data>): NodeProps<Data> => ({
  id: 'n', data: { ...base, ...data } as Data, selected: false, type: 'traefikNode', isConnectable: false,
  xPos: 0, yPos: 0, zIndex: 0, dragging: false,
});
const renderNode = (data: Partial<Data>) => render(<ReactFlowProvider><TraefikNode {...props(data)} /></ReactFlowProvider>);

describe('TraefikNode state (canvas Lot 1)', () => {
  it('nothing pending → no state badge', () => {
    drift.current = { recreateRequired: false, reasons: [], detectedBy: 'labels' };
    renderNode({ id: 'i1', configDirty: false });
    expect(screen.queryByTestId('recreate-required')).toBeNull();
    expect(screen.queryByTestId('config-dirty')).toBeNull();
  });
  it('static drift (B4) → "Recreate required" naming the reasons; configDirty → "Config pending apply"', () => {
    drift.current = { recreateRequired: true, reasons: ['static-config', 'credential-env'], detectedBy: 'labels' };
    renderNode({ id: 'i1', configDirty: true });
    expect(screen.getByTestId('recreate-required')).toHaveAttribute('title', expect.stringContaining('static-config, credential-env'));
    expect(screen.getByTestId('config-dirty')).toHaveTextContent('canvas:node.configPending');
  });
});

describe('TraefikNode ports', () => {
  it('internal dispatcher (parentId, no rows) → HTTP only', () => {
    renderNode({ parentId: 'master', role: 'DISPATCHER' as Data['role'] });
    expect(screen.getByText(/HTTP: :80/)).toBeInTheDocument();
    expect(screen.queryByText(/HTTPS/)).toBeNull();
  });

  it('master (no parent) → HTTP + HTTPS', () => {
    renderNode({ parentId: null, role: 'MASTER' as Data['role'] });
    expect(screen.getByText(/HTTP: :80/)).toBeInTheDocument();
    expect(screen.getByText(/HTTPS: :443/)).toBeInTheDocument();
  });

  it('real entrypoint rows → their names and ports', () => {
    renderNode({
      parentId: null, role: 'MASTER' as Data['role'],
      entryPoints: [ep('web', 8080, 'HTTP'), ep('websecure', 8443, 'HTTPS')],
    });
    expect(screen.getByText(/HTTP: :8080/)).toHaveTextContent('(web)');
    expect(screen.getByText(/HTTPS: :8443/)).toHaveTextContent('(websecure)');
    expect(screen.queryByText(/:443\b/)).toBeNull();
  });
});
