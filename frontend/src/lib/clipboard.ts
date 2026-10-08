// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The ONE clipboard primitive: copy text and ALWAYS say what happened (never a silent failure).
 *  1. navigator.clipboard.writeText — only in a secure context (HTTPS, localhost);
 *  2. otherwise (plain HTTP on a LAN address) or if it is refused: the legacy hidden-textarea
 *     + document.execCommand('copy') — deprecated, but the only way outside a secure context;
 *  3. if that fails too: the visible source text (when given) is selected and the user is told
 *     to copy it manually (Ctrl+C / ⌘C).
 */
import toast from 'react-hot-toast';
import i18n from 'i18next';

export type CopyOutcome = 'copied' | 'manual';

function legacyCopy(text: string): boolean {
  if (typeof document.execCommand !== 'function') return false;
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  Object.assign(area.style, { position: 'fixed', top: '0', left: '0', opacity: '0' });
  const previous = document.activeElement as HTMLElement | null;
  document.body.appendChild(area);
  try {
    area.select();
    area.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
    previous?.focus?.();
  }
}

/** Select the text of `el` so the user can press Ctrl+C / ⌘C. */
export function selectContents(el: HTMLElement): void {
  const range = document.createRange();
  range.selectNodeContents(el);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

export async function copyText(text: string, successMessage: string, source?: HTMLElement | null): Promise<CopyOutcome> {
  if (window.isSecureContext && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(successMessage);
      return 'copied';
    } catch { /* refused (permissions, focus): fall back below */ }
  }
  if (legacyCopy(text)) {
    toast.success(successMessage);
    return 'copied';
  }
  if (source) selectContents(source);
  toast.error(i18n.t(source ? 'common:clipboard.manualSelected' : 'common:clipboard.manual'), { duration: 8000 });
  return 'manual';
}
