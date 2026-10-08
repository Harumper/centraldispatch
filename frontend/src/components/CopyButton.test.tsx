// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18n from '../i18n';
import CopyButton from './CopyButton';

const copy = vi.hoisted(() => ({ copyText: vi.fn() }));
vi.mock('../lib/clipboard', () => copy);
beforeEach(async () => { vi.clearAllMocks(); await i18n.changeLanguage('en'); });

describe('CopyButton', () => {
  it('reflects « copied »', async () => {
    copy.copyText.mockResolvedValue('copied');
    render(<CopyButton text="abc" label="Copy" successMessage="Copied" />);
    await userEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(copy.copyText).toHaveBeenCalledWith('abc', 'Copied', undefined);
    await waitFor(() => expect(screen.getByRole('button')).toHaveAttribute('data-copy-state', 'copied'));
  });
  it('reflects « copy manually » and passes the source element to select', async () => {
    copy.copyText.mockResolvedValue('manual');
    const ref = { current: document.createElement('pre') };
    render(<CopyButton text="abc" label="Copy" successMessage="Copied" sourceRef={ref} />);
    await userEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(copy.copyText).toHaveBeenCalledWith('abc', 'Copied', ref.current);
    await waitFor(() => expect(screen.getByRole('button')).toHaveAttribute('data-copy-state', 'manual'));
    expect(screen.getByRole('button')).toHaveAttribute('title', 'Copy manually (Ctrl+C / ⌘C)');
  });
});
