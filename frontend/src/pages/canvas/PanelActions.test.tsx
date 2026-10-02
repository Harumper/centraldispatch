// SPDX-License-Identifier: AGPL-3.0-or-later
/** Actionable canvas panel: container actions (page, logs, Recreate gated by traefik:deploy, Traefik only) and flow links (domain routes tab, service, instance). */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ContainerActions, FlowLinks } from './PanelActions';
import { containerLinks, canRecreate, flowLinks } from './panelActions';
import { useAuthStore } from '../../stores/authStore';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
const grant = (perms: string[]) => useAuthStore.setState({ hasPermission: (p: string) => perms.includes(p), hasAnyPermission: (ps: string[]) => ps.some(p => perms.includes(p)) } as never);

const traefik = { instanceId: 'i1', target: 'traefik' as const, title: 'master', subtitle: 'MASTER' };
const waf = { instanceId: 'd1', target: 'waf' as const, title: 'waf-lab', subtitle: 'WAF · lab' };

describe('panelActions helpers', () => {
  it('container links: instance page + logs tab; WAF page + events tab; Recreate for Traefik only', () => {
    expect(containerLinks(traefik)).toEqual({ page: '/containers/i1', logs: '/containers/i1?tab=logs' });
    expect(containerLinks(waf)).toEqual({ page: '/waf/d1', logs: '/waf/d1?tab=events' });
    expect(canRecreate(traefik)).toBe(true); expect(canRecreate(waf)).toBe(false);
  });
  it('flow links follow what the flow stands for', () => {
    const base = { instanceId: 'm1', instanceName: 'master', filter: {}, title: '', subtitle: '' };
    expect(flowLinks({ ...base, links: { serviceId: 's1', domainId: 'dom1' } })).toEqual([{ key: 'domain', href: '/domains/dom1?tab=routes' }, { key: 'service', href: '/services/s1?tab=routes' }]);
    expect(flowLinks({ ...base, links: { domainId: 'dom1', instanceId: 'd1' } })).toEqual([{ key: 'domain', href: '/domains/dom1?tab=routes' }, { key: 'instance', href: '/containers/d1' }]);
    expect(flowLinks({ ...base, links: {} })).toEqual([]);
  });
});

describe('ContainerActions', () => {
  it('with traefik:deploy: page + logs links and a Recreate button that hands the selection back', async () => {
    grant(['traefik:read', 'traefik:deploy']);
    const onRecreate = vi.fn();
    render(<MemoryRouter><ContainerActions selection={traefik} onRecreate={onRecreate} /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'canvas:actions.openPage' })).toHaveAttribute('href', '/containers/i1');
    expect(screen.getByRole('link', { name: 'canvas:actions.logs' })).toHaveAttribute('href', '/containers/i1?tab=logs');
    await userEvent.click(screen.getByRole('button', { name: 'containers:recreate' }));
    expect(onRecreate).toHaveBeenCalledWith(traefik);
  });
  it('without traefik:deploy: no Recreate button; WAF container: never a Recreate button, WAF links', () => {
    grant(['traefik:read']);
    const { unmount } = render(<MemoryRouter><ContainerActions selection={traefik} onRecreate={vi.fn()} /></MemoryRouter>);
    expect(screen.queryByRole('button', { name: 'containers:recreate' })).toBeNull();
    expect(screen.getByRole('link', { name: 'canvas:actions.openPage' })).toBeInTheDocument();
    unmount();
    grant(['traefik:deploy']);
    render(<MemoryRouter><ContainerActions selection={waf} onRecreate={vi.fn()} /></MemoryRouter>);
    expect(screen.queryByRole('button', { name: 'containers:recreate' })).toBeNull();
    expect(screen.getByRole('link', { name: 'canvas:actions.logs' })).toHaveAttribute('href', '/waf/d1?tab=events');
  });
});

describe('FlowLinks', () => {
  it('renders one link per target, nothing when the flow has none', () => {
    const sel = { instanceId: 'd1', instanceName: 'lab', filter: { service: 'x' }, title: 'Grafana', subtitle: 'x', links: { serviceId: 's1', domainId: 'dom1' } };
    const { unmount } = render(<MemoryRouter><FlowLinks selection={sel} /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'canvas:actions.domain' })).toHaveAttribute('href', '/domains/dom1?tab=routes');
    expect(screen.getByRole('link', { name: 'canvas:actions.service' })).toHaveAttribute('href', '/services/s1?tab=routes');
    unmount();
    render(<MemoryRouter><FlowLinks selection={{ ...sel, links: {} }} /></MemoryRouter>);
    expect(screen.queryByTestId('panel-links')).toBeNull();
  });
});
