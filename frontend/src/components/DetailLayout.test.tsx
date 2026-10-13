// SPDX-License-Identifier: AGPL-3.0-or-later
/** Pins the DetailLayout contract: the classes every migrated detail page relies on, and the tab a11y roles. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DetailLayout from './DetailLayout';

const Icon = ({ className }: { className?: string }) => <svg className={className} data-testid="tab-icon" />;
const base = {
  back: { label: 'Back', onClick: vi.fn() },
  icon: <div data-testid="icon-square" className="p-3 rounded-xl bg-cyan-500/20" />,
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
    expect(tablist.className).toBe('flex gap-2 mb-8 pb-4 border-b border-border/50');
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
