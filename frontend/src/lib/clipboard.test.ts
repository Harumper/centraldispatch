// SPDX-License-Identifier: AGPL-3.0-or-later
/** Clipboard: secure API when possible, legacy execCommand outside a secure context, else select + say so. Never silent. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import toast from 'react-hot-toast';
import i18n from '../i18n';
import { copyText } from './clipboard';

vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
const setSecure = (secure: boolean, writeText?: (t: string) => Promise<void>) => {
  Object.defineProperty(window, 'isSecureContext', { value: secure, configurable: true });
  Object.defineProperty(navigator, 'clipboard', { value: writeText ? { writeText } : undefined, configurable: true });
};
const exec = vi.fn((_cmd: string) => true);
beforeEach(async () => {
  vi.clearAllMocks();
  await i18n.changeLanguage('en');
  Object.defineProperty(document, 'execCommand', { value: exec, configurable: true, writable: true });
});
afterEach(() => { window.getSelection()?.removeAllRanges(); });

describe('copyText', () => {
  it('secure context: navigator.clipboard.writeText, « copied »', async () => {
    const writeText = vi.fn(async () => undefined);
    setSecure(true, writeText);
    expect(await copyText('abc', 'Copied')).toBe('copied');
    expect(writeText).toHaveBeenCalledWith('abc');
    expect(exec).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('Copied');
  });
  it('insecure context (plain HTTP on a LAN IP, no navigator.clipboard): legacy execCommand copies the text', async () => {
    setSecure(false);
    let copied = '';
    exec.mockImplementationOnce(() => { copied = document.querySelector('textarea')!.value; return true; });
    expect(await copyText('script…', 'Copied')).toBe('copied');
    expect(exec).toHaveBeenCalledWith('copy');
    expect(copied).toBe('script…');
    expect(document.querySelector('textarea')).toBeNull(); // the helper textarea is removed
    expect(toast.success).toHaveBeenCalledWith('Copied');
  });
  it('the secure API refused (permissions): falls back to execCommand', async () => {
    setSecure(true, vi.fn(async () => { throw new Error('NotAllowedError'); }));
    expect(await copyText('x', 'Copied')).toBe('copied');
    expect(exec).toHaveBeenCalledWith('copy');
  });
  it('everything fails: the source text is SELECTED and the user is told to copy manually (never silent)', async () => {
    setSecure(false);
    exec.mockReturnValueOnce(false);
    const pre = document.createElement('pre'); pre.textContent = 'sudo sh enroll.sh'; document.body.appendChild(pre);
    expect(await copyText('sudo sh enroll.sh', 'Copied', pre)).toBe('manual');
    expect(window.getSelection()?.toString()).toBe('sudo sh enroll.sh');
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/the text is selected — press Ctrl\+C/), expect.anything());
    pre.remove();
  });
  it('everything fails and no visible source: still an explicit message', async () => {
    setSecure(false);
    exec.mockImplementationOnce(() => { throw new Error('unsupported'); });
    expect(await copyText('x', 'Copied')).toBe('manual');
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/select the text and press Ctrl\+C/), expect.anything());
  });
});
