// SPDX-License-Identifier: AGPL-3.0-or-later
/** Pins the DetailLayout contract: the classes every migrated detail page relies on, and the tab a11y roles. */
import '../i18n';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DangerZone from './DangerZone';
import userEvent from '@testing-library/user-event';
import DetailLayout, { DANGER_TAB } from './DetailLayout';

const Icon = ({ className }: { className?: string }) => <svg className={className} data-testid="tab-icon" />;
const base = {
  back: { label: 'Back', onClick: vi.fn() },
  icon: <div data-testid="icon-square" className="p-3 rounded-xl bg-info-bg" />,
  title: 'example.fr',
};

describe('DetailLayout', () => {
  it('container, back, header, badges, actions, tabs and content card carry the reference classes', async () => {
    const onChange = vi.fn();
    const { container } = render(
      <DetailLayout {...base} subtitle="Assigned to master" badges={<span>OVH</span>} actions={<button>Export</button>}
        belowHeader={<div data-testid="below" />}
        tabs={{ items: [{ key: 'general', label: 'General', icon: Icon }, { key: 'routes', label: 'Routes' }], active: 'general', onChange }}>
        <p>content</p>
      </DetailLayout>
    );
    expect(container.firstElementChild!.className).toBe('p-4 sm:p-8 max-w-7xl mx-auto');
    // Wrap-safe header since the certificate detail fix: a long title / many badges wrap inside the window.
    expect(screen.getByRole('heading', { level: 1, name: 'example.fr' }).className).toBe('text-2xl font-bold text-content-primary [overflow-wrap:anywhere]');
    await userEvent.click(screen.getByRole('button', { name: /Back/ }));
    expect(base.back.onClick).toHaveBeenCalled();
    expect(screen.getByText('Assigned to master')).toBeInTheDocument();
    expect(screen.getByText('OVH').parentElement!.className).toBe('flex flex-wrap items-center gap-2 mt-1.5');
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument();
    expect(screen.getByTestId('below')).toBeInTheDocument();

    const tablist = screen.getByRole('tablist');
    expect(tablist.className).toBe('flex gap-2 mb-8 pb-4 border-b border-border/50 overflow-x-auto shrink-0');
    const [general, routes] = screen.getAllByRole('tab');
    expect(general).toHaveAttribute('aria-selected', 'true');
    expect(general.className).toContain('bg-primary-600 text-white');
    expect(general.className).toContain('px-5 py-2.5 rounded-lg');
    expect(routes).toHaveAttribute('aria-selected', 'false');
    expect(routes.className).toContain('bg-surface-secondary text-content-secondary');
    expect(screen.getByTestId('tab-icon')).toHaveClass('h-4 w-4');
    await userEvent.click(routes);
    expect(onChange).toHaveBeenCalledWith('routes');

    expect(screen.getByText('content').parentElement!.className).toBe('bg-surface-secondary rounded-xl border border-border p-8');
  });

  it('card=false leaves the children bare; maxWidth 3xl; no tabs → no tablist', () => {
    const { container } = render(<DetailLayout {...base} card={false} maxWidth="3xl"><p>bare</p></DetailLayout>);
    expect(container.firstElementChild!.className).toBe('p-4 sm:p-8 max-w-3xl mx-auto');
    expect(screen.getByText('bare').parentElement!.className).toBe('p-4 sm:p-8 max-w-3xl mx-auto');
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('lot A — tabs scroll sideways on a narrow screen (never wrap the page); each tab keeps its width', () => {
    render(<DetailLayout {...base} tabs={{ items: ['a', 'b', 'c', 'd', 'e', 'f'].map((k) => ({ key: k, label: k })), active: 'a', onChange: vi.fn() }}><p>x</p></DetailLayout>);
    expect(screen.getByRole('tablist')).toHaveClass('overflow-x-auto');
    for (const tab of screen.getAllByRole('tab')) expect(tab).toHaveClass('shrink-0', 'whitespace-nowrap');
  });

  it('« More / Links » zone under the header (real links), above the tabs; no links → no zone', () => {
    const { rerender } = render(<MemoryRouter><DetailLayout {...base} links={[{ label: 'master', to: '/containers/m', testId: 'link-m' }, { label: 'WAF', to: '/waf/m' }]}
      tabs={{ items: [{ key: 'a', label: 'A' }], active: 'a', onChange: vi.fn() }}><p>content</p></DetailLayout></MemoryRouter>);
    const nav = screen.getByTestId('detail-links');
    expect(within(nav).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['/containers/m', '/waf/m']);
    expect(nav.compareDocumentPosition(screen.getByRole('tablist')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    rerender(<MemoryRouter><DetailLayout {...base} tabs={{ items: [{ key: 'a', label: 'A' }], active: 'a', onChange: vi.fn() }}><p>c</p></DetailLayout></MemoryRouter>);
    expect(screen.queryByTestId('detail-links')).toBeNull();
  });

  it('the danger zone is its OWN LAST tab « Danger zone »: never shown on another tab, alone when that tab is active; without tabs, at the bottom of the view', async () => {
    const onChange = vi.fn();
    const zone = <DangerZone heading="Delete it" action={{ label: 'Delete', onClick: vi.fn() }} />;
    const { rerender } = render(<DetailLayout {...base} tabs={{ items: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }], active: 'a', onChange }} dangerZone={zone}><p>content</p></DetailLayout>);
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['A', 'B', 'Danger zone']);
    expect(screen.queryByTestId('danger-zone')).toBeNull();
    await userEvent.click(screen.getByRole('tab', { name: 'Danger zone' }));
    expect(onChange).toHaveBeenCalledWith(DANGER_TAB);
    rerender(<DetailLayout {...base} tabs={{ items: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }], active: DANGER_TAB, onChange }} dangerZone={zone}><p>content</p></DetailLayout>);
    expect(screen.getByTestId('danger-zone')).toBeInTheDocument();
    expect(screen.getByText('content').closest('.p-8')).toBeNull(); // no content card on that tab (the page's panels answer to their own tabs; its dialogs still mount)
    rerender(<DetailLayout {...base} dangerZone={zone}><p>single view</p></DetailLayout>);
    expect(screen.getByText('single view').compareDocumentPosition(screen.getByTestId('danger-zone')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy(); // the user page: at the bottom
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('lot A — fill: the page takes its given height and the card the rest (flex-1, a rem floor, never px); off by default', () => {
    const { container, rerender } = render(<DetailLayout {...base} fill><p>logs</p></DetailLayout>);
    expect(container.firstElementChild).toHaveClass('h-full', 'flex', 'flex-col');
    expect(screen.getByText('logs').parentElement).toHaveClass('flex-1', 'min-h-[24rem]', 'flex', 'flex-col');
    rerender(<DetailLayout {...base}><p>form</p></DetailLayout>);
    expect(container.firstElementChild).not.toHaveClass('h-full');
  });

  it('loading and notFound reproduce the shared waiting states', () => {
    const a = render(<DetailLayout {...base} loading />);
    expect(a.container.querySelector('.animate-spin')).not.toBeNull();
    a.unmount();
    render(<DetailLayout {...base} notFound={{ label: 'Not found' }} />);
    expect(screen.getByText('Not found')).toHaveClass('text-center', 'py-24');
    expect(screen.getByRole('button', { name: /Back/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading')).toBeNull();
  });
});
