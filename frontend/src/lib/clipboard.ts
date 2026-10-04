// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The ONE clipboard primitive (Q4): copy text, confirm with a toast. Replaces six
 * hand-rolled navigator.clipboard + toast pairs; rendering stays with the callers.
 */
import toast from 'react-hot-toast';

export async function copyText(text: string, successMessage: string): Promise<void> {
  await navigator.clipboard.writeText(text);
  toast.success(successMessage);
}
