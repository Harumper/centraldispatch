// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Tints lot — each ConfirmModal variant's button is a solid fill with ITS light text (WCAG AA in every theme): danger and
 * warning on their tokens (btn-danger / btn-warning), info on primary-700 + white; never text-content-primary (dark text on
 * a saturated fill in the light theme).
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmProvider } from './ConfirmModal';
import { useConfirm } from '../hooks/useConfirm';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

function Ask({ variant }: { variant: 'danger' | 'warning' | 'info' }) {
  const confirm = useConfirm();
  return <button type="button" onClick={() => void confirm({ title: 'T', message: 'M', confirmLabel: 'Go', variant })}>ask</button>;
}

describe('ConfirmModal — solid fills with their own light text', () => {
  it.each([['danger', 'btn-danger'], ['warning', 'btn-warning'], ['info', 'bg-primary-700']] as const)('%s → %s, light text, no text-content-primary', async (variant, cls) => {
    render(<ConfirmProvider><Ask variant={variant} /></ConfirmProvider>);
    await userEvent.click(screen.getByRole('button', { name: 'ask' }));
    const go = within(await screen.findByRole('dialog')).getByRole('button', { name: 'Go' });
    expect(go).toHaveClass(cls);
    expect(go.className).not.toContain('text-content-primary');
    if (variant === 'info') expect(go).toHaveClass('text-white');
  });
});
