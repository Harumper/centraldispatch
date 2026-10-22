// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings socle — the shared primitives, each on its own: one section style, a validated list, a label/control grid, the save bar, the counter tiles. */
import '../../i18n';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SettingsSection from './SettingsSection';
import ListEditor from './ListEditor';
import FormGrid, { FormRow } from './FormGrid';
import SaveBar from './SaveBar';
import StatTiles from './StatTiles';

describe('settings socle', () => {
  it('SettingsSection: ONE heading level (h2), its help, ONE card colour', () => {
    render(<SettingsSection title="Resolution" help="How names resolve" testId="s"><p>x</p></SettingsSection>);
    expect(screen.getByRole('heading', { level: 2, name: 'Resolution' })).toHaveClass('text-base', 'font-semibold');
    expect(screen.getByText('How names resolve')).toBeInTheDocument();
    expect(screen.getByTestId('s')).toHaveClass('bg-surface-tertiary/30', 'rounded-xl', 'border');
  });

  it('ListEditor: add with + or Enter, remove with ×; an entry refused INLINE with its reason (never added); the list rule said under it', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<ListEditor id="sfx" values={['.lan']} onChange={onChange} placeholder=".home"
      validate={(v) => (v.startsWith('.') ? null : 'must start with a dot')} validateList={(vs) => (vs.length > 1 ? 'too many' : null)} />);
    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox'), 'home{Enter}');
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByTestId('sfx-error')).toHaveTextContent('must start with a dot');
    await user.clear(screen.getByRole('textbox'));
    await user.type(screen.getByRole('textbox'), '.home');
    await user.click(screen.getByRole('button', { name: /Add/i }));
    expect(onChange).toHaveBeenLastCalledWith(['.lan', '.home']);
    await user.click(screen.getByRole('button', { name: /\.lan/ }));
    expect(onChange).toHaveBeenLastCalledWith([]);
    rerender(<ListEditor id="sfx" values={['.a', '.b']} onChange={onChange} placeholder="" validateList={(vs) => (vs.length > 1 ? 'too many' : null)} />);
    expect(screen.getByTestId('sfx-error')).toHaveTextContent('too many');
  });

  it('FormGrid / FormRow: a real label for its control (htmlFor), help and error under the control, the 12rem grid', () => {
    const { container } = render(<FormGrid><FormRow id="ip" label="Target IP" hint="LAN address" error="invalid"><input id="ip" /></FormRow></FormGrid>);
    expect(screen.getByLabelText('Target IP')).toHaveAttribute('id', 'ip');
    expect(screen.getByText('LAN address')).toBeInTheDocument();
    expect(screen.getByTestId('ip-error')).toHaveTextContent('invalid');
    expect(container.firstElementChild!.className).toContain('sm:grid-cols-[12rem_minmax(0,1fr)]');
  });

  it('SaveBar: says « unsaved » only when dirty; Reset / Save act only then; calls the page\'s own save', async () => {
    const onSave = vi.fn(); const onReset = vi.fn();
    const { rerender } = render(<SaveBar dirty={false} onReset={onReset} onSave={onSave} />);
    const bar = screen.getByTestId('settings-save-bar');
    expect(bar).not.toHaveTextContent('Unsaved');
    for (const b of within(bar).getAllByRole('button')) expect(b).toBeDisabled();
    rerender(<SaveBar dirty onReset={onReset} onSave={onSave} />);
    expect(bar).toHaveTextContent('Unsaved changes');
    await userEvent.click(within(bar).getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalled();
    expect(bar).toHaveClass('sticky', 'bottom-0', '-mx-6', '-mb-6');
  });

  it('StatTiles: tokens for the tone; while loading a placeholder, never a silent 0', () => {
    const items = [{ key: 'zones', label: 'Zones', value: 3 }, { key: 'alerts', label: 'Alerts', value: 1, tone: 'danger' as const }];
    const { rerender } = render(<StatTiles items={items} loading />);
    expect(screen.getByTestId('stat-zones-loading')).toBeInTheDocument();
    expect(screen.queryByText('3')).toBeNull();
    rerender(<StatTiles items={items} />);
    expect(screen.getByText('1')).toHaveClass('text-danger');
  });
});
