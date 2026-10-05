// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * "Update all" button: the confirmation lists the targeted instances and their
 * count; confirming starts the all-available run, cancelling does not; nothing
 * pending → button disabled.
 */
import '../../i18n'; // real locales: the EN strings below come from settings.json
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmProvider } from '../../components/ConfirmModal';
import UpdateAllRow from './UpdateAllRow';

const run = { mutate: vi.fn(), isPending: false, progressLabel: null as string | null };
const pending = [
  { instanceId: 'i1', instanceName: 'beta' },
  { instanceId: 'i2', instanceName: 'alpha' },
];

function renderRow(list = pending, override: Partial<typeof run> = {}) {
  return render(
    <ConfirmProvider>
      <UpdateAllRow pendingInstances={list} run={{ ...run, ...override }} />
    </ConfirmProvider>
  );
}

beforeEach(() => { run.mutate.mockClear(); });

describe('UpdateAllRow', () => {
  it('confirmation lists the targeted instances with their count, then starts the run', async () => {
    const user = userEvent.setup();
    renderRow();
    await user.click(screen.getByRole('button', { name: /Update all \(2\)/ }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Update all (2)')).toBeInTheDocument();
    const message = dialog.querySelector('#confirm-dialog-desc')!.textContent!;
    expect(message).toContain('update 2 instance(s)');
    expect(message).toContain('• beta');
    expect(message).toContain('• alpha');
    expect(message).toMatch(/goes down briefly/);
    expect(message).toMatch(/ignores the master switch, per-instance opt-in and the maintenance window/);
    expect(message).toMatch(/WAF sidecars are not updated/);
    expect(run.mutate).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Update 2 instance(s)' }));
    expect(run.mutate).toHaveBeenCalledTimes(1);
  });

  it('cancelling the confirmation starts nothing', async () => {
    const user = userEvent.setup();
    renderRow();
    await user.click(screen.getByRole('button', { name: /Update all \(2\)/ }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(run.mutate).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('nothing pending → disabled button and a hint to run a check first', () => {
    renderRow([]);
    expect(screen.getByRole('button', { name: 'Update all' })).toBeDisabled();
    expect(screen.getByText(/run a check first/)).toBeInTheDocument();
  });

  it('shows the polled progress while the run is pending', () => {
    renderRow(pending, { isPending: true, progressLabel: '1/2 · beta' });
    expect(screen.getByRole('button', { name: /1\/2 · beta/ })).toBeInTheDocument();
  });
});
