// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** K2 — the enrollment script in commented blocks: copy all, save as a file, block-by-block copy, the encoded line as an alternative. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18n from '../../i18n';
import ThrowawayScript from './ThrowawayScript';
import { scriptBlocks } from './scriptBlocks';

const copy = vi.hoisted(() => ({ copyText: vi.fn(async () => 'copied') }));
vi.mock('../../lib/clipboard', () => copy);
const SCRIPT = [
  '#!/bin/sh', '# header', '',
  '# ───── 1. Preflight ─────', 'set -eu', '',
  '# ───── 2. Install Nebula ─────', 'install -m 0755 n /usr/local/bin/nebula', '',
  '# ───── 3. Certificates ─────', "printf '%s' 'QQ==' | base64 -d > /etc/nebula/ca.crt", '',
].join('\n');
const session = { sessionId: 's', pendingIp: '10.88.255.254', expiresAt: new Date().toISOString(), command: "printf '%s' 'B64' | base64 -d | sudo sh", script: SCRIPT, fileName: 'enroll-nas.sh' };
beforeEach(async () => { vi.clearAllMocks(); await i18n.changeLanguage('fr'); });

describe('scriptBlocks', () => {
  it('splits on the block separators, with number and title', () => {
    expect(scriptBlocks(SCRIPT).map((b) => [b.n, b.title])).toEqual([[1, 'Preflight'], [2, 'Install Nebula'], [3, 'Certificates']]);
    expect(scriptBlocks(SCRIPT)[0].text).toBe('# ───── 1. Preflight ─────\nset -eu\n');
  });
});

describe('ThrowawayScript', () => {
  it('shows the readable script; « Copier tout » copies it whole', async () => {
    render(<ThrowawayScript session={session} />);
    expect(screen.getByTestId('throwaway-script-body').textContent).toBe(SCRIPT);
    expect(screen.getByText(/sudo sh enroll-nas\.sh/, { selector: 'code' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Copier tout' }));
    expect(copy.copyText).toHaveBeenCalledWith(SCRIPT, expect.any(String), screen.getByTestId('throwaway-script-body'));
  });
  it('« Télécharger » saves the script as enroll-<name>.sh', async () => {
    const created: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => { created.push(b); return 'blob:x'; });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { expect(this.download).toBe('enroll-nas.sh'); });
    render(<ThrowawayScript session={session} />);
    await userEvent.click(screen.getByRole('button', { name: 'Télécharger enroll-nas.sh' }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(await created[0].text()).toBe(SCRIPT);
  });
  it('block by block: one copy per block; the encoded line stays available', async () => {
    render(<ThrowawayScript session={session} />);
    const blocks = screen.getByTestId('throwaway-blocks');
    await userEvent.click(within(blocks).getByText('Bloc par bloc'));
    await userEvent.click(within(blocks).getByRole('button', { name: 'Copier le bloc 2' }));
    expect(copy.copyText).toHaveBeenCalledWith('# ───── 2. Install Nebula ─────\ninstall -m 0755 n /usr/local/bin/nebula\n', expect.any(String), screen.getByTestId('throwaway-block-2'));
    expect(screen.getByTestId('throwaway-command')).toHaveTextContent('| sudo sh');
  });
});
