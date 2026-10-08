// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Icon button that copies `text` (lib/clipboard.ts: secure API, legacy fallback, else manual)
 * and shows the outcome for a few seconds: copied ✓ or « copy manually » ⚠ (the source text,
 * when given, is then selected).
 */
import { useEffect, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { ClipboardDocumentIcon, CheckIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { copyText, type CopyOutcome } from '../lib/clipboard';

interface Props { text: string; label: string; successMessage: string; sourceRef?: RefObject<HTMLElement | null>; className?: string }

export default function CopyButton({ text, label, successMessage, sourceRef, className = '' }: Props) {
  const { t } = useTranslation('common');
  const [outcome, setOutcome] = useState<CopyOutcome | null>(null);
  useEffect(() => {
    if (!outcome) return undefined;
    const id = setTimeout(() => setOutcome(null), outcome === 'copied' ? 2000 : 8000);
    return () => clearTimeout(id);
  }, [outcome]);
  const Icon = outcome === 'copied' ? CheckIcon : outcome === 'manual' ? ExclamationTriangleIcon : ClipboardDocumentIcon;
  const title = outcome === 'manual' ? t('clipboard.manualShort') : label;
  return (
    <button type="button" aria-label={label} title={title} data-copy-state={outcome ?? 'idle'}
      className={`p-2 hover:text-content-primary ${outcome === 'copied' ? 'text-green-400' : outcome === 'manual' ? 'text-amber-400' : 'text-content-secondary'} ${className}`}
      onClick={async () => setOutcome(await copyText(text, successMessage, sourceRef?.current))}>
      <Icon className="h-5 w-5" />
    </button>
  );
}
