/** Split-DNS S2: the "Local DNS" badge keys on the API's localZone flag — list, grid and canvas block node alike. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ReactFlowProvider } from 'reactflow';
import type { NodeProps } from 'reactflow';
import DomainListItem from './DomainListItem';
import DomainGridItem from './DomainGridItem';
import DomainBlockNode from '../../components/nodes/DomainBlockNode';
import type { DomainWithCounts } from './types';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, d?: string) => (typeof d === 'string' ? d : k) }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const base = { id: 'd1', name: 'lab.example.test', provider: 'OVH', certificateType: 'LETSENCRYPT', syncStatus: 'OK', routes: [], forceHttps: true, wwwRedirect: 'NONE' } as unknown as DomainWithCounts;
const wrap = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('Local DNS badge = localZone', () => {
  it('list item: badge when localZone, none otherwise (provider OVH either way)', () => {
    const a = wrap(<DomainListItem domain={{ ...base, localZone: true }} />);
    expect(screen.getByText('Local DNS')).toBeInTheDocument();
    a.unmount();
    wrap(<DomainListItem domain={{ ...base, localZone: false }} />);
    expect(screen.queryByText('Local DNS')).toBeNull();
  });

  it('grid item: Local badge when localZone', () => {
    wrap(<DomainGridItem domain={{ ...base, localZone: true }} />);
    expect(screen.getByText('Local')).toBeInTheDocument();
  });

  it('canvas block node: Local DNS badge from localZone, not from provider LOCAL', () => {
    const props = (data: Record<string, unknown>) => ({ id: 'n', type: 'domainBlockNode', selected: false, isConnectable: false, xPos: 0, yPos: 0, zIndex: 0, dragging: false, data } as unknown as NodeProps);
    const a = render(<ReactFlowProvider><DomainBlockNode {...props({ id: 'd1', name: 'lab.example.test', provider: 'OVH', localZone: true, certificateType: 'LETSENCRYPT', syncStatus: 'OK', serviceCount: 0, onlineCount: 0, offlineCount: 0 })} /></ReactFlowProvider>);
    expect(screen.getByText('Local DNS')).toBeInTheDocument();
    a.unmount();
    render(<ReactFlowProvider><DomainBlockNode {...props({ id: 'd2', name: 'nas.lan', provider: 'LOCAL', localZone: false, certificateType: 'NONE', syncStatus: 'OK', serviceCount: 0, onlineCount: 0, offlineCount: 0 })} /></ReactFlowProvider>);
    expect(screen.queryByText('Local DNS')).toBeNull();
    expect(screen.getByText('LCL')).toBeInTheDocument(); // provider badge stays
  });
});
