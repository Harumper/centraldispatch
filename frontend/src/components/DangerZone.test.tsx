// SPDX-License-Identifier: AGPL-3.0-or-later
/** The ONE danger zone: single wording, tokens only, the action disabled / pending / gated as asked. */
import '../i18n';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DangerZone from './DangerZone';
import { useAuthStore } from '../stores/authStore';

describe('DangerZone', () => {
  beforeEach(() => useAuthStore.setState({ hasPermission: () => true, hasAnyPermission: () => true } as never));

  it('« Danger zone » by default, the heading and its consequence, the button calls the action — theme tokens, no raw red text', async () => {
    const onClick = vi.fn();
    render(<DangerZone heading="Delete this domain" description="Cannot be undone." action={{ label: 'Delete', onClick }} />);
    const zone = screen.getByTestId('danger-zone');
    expect(screen.getByRole('heading', { name: 'Danger zone' })).toHaveClass('text-danger');
    expect(zone).toHaveClass('border-danger-border');
    expect(zone.innerHTML).not.toMatch(/text-red-400|border-red-500/);
    expect(zone).toHaveTextContent('Delete this domain');
    expect(zone).toHaveTextContent('Cannot be undone.');
    await userEvent.click(screen.getByRole('button', { name: /Delete/ }));
    expect(onClick).toHaveBeenCalled();
  });

  it('disabled or pending: not clickable; the pending label replaces the label; extra content under the row', () => {
    const { rerender } = render(<DangerZone heading="h" action={{ label: 'Delete', onClick: vi.fn(), disabled: true }}><p>blocked by x</p></DangerZone>);
    expect(screen.getByTestId('danger-zone-action')).toBeDisabled();
    expect(screen.getByText('blocked by x')).toBeInTheDocument();
    rerender(<DangerZone heading="h" action={{ label: 'Delete', pendingLabel: 'Deleting…', onClick: vi.fn(), pending: true }} />);
    expect(screen.getByTestId('danger-zone-action')).toBeDisabled();
    expect(screen.getByTestId('danger-zone-action')).toHaveTextContent('Deleting…');
  });

  it('a permission it lacks hides the button (Gate), the zone still says what it is', () => {
    useAuthStore.setState({ hasPermission: () => false, hasAnyPermission: () => false } as never);
    render(<DangerZone heading="Delete this backend" action={{ label: 'Delete', onClick: vi.fn(), permission: 'backends:delete' }} />);
    expect(screen.getByTestId('danger-zone')).toHaveTextContent('Delete this backend');
    expect(screen.queryByTestId('danger-zone-action')).toBeNull();
  });
});
