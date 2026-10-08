// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * « To do on the machine »: commands the SERVER returned after an action succeeded (e.g. removing
 * an agent from a machine CentralDispatch cannot reach). Generic — the core knows nothing of what
 * they are for; shown once, with a copy button, then closed.
 */
import { useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { CommandLineIcon } from '@heroicons/react/24/outline';
import CopyButton from './CopyButton';

interface Props { title: string; intro: string; commands: string[]; onClose: () => void }

export default function CommandsDialog({ title, intro, commands, onClose }: Props) {
  const { t } = useTranslation('common');
  const titleId = useId();
  const ref = useRef<HTMLPreElement>(null);
  const text = commands.join('\n');
  return (
    <div className="fixed inset-0 bg-surface-overlay flex items-center justify-center z-[70]">
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="bg-surface-secondary rounded-xl p-6 w-full max-w-2xl mx-4 border border-border shadow-2xl" data-testid="commands-dialog">
        <div className="flex items-start gap-4">
          <div className="p-2 rounded-lg bg-primary-500/20"><CommandLineIcon className="h-6 w-6 text-primary-400" aria-hidden="true" /></div>
          <div className="flex-1 min-w-0 space-y-3">
            <h3 id={titleId} className="text-lg font-semibold text-content-primary">{title}</h3>
            <p className="text-sm text-content-secondary">{intro}</p>
            <div className="relative">
              <pre ref={ref} className="text-sm font-mono text-content-primary bg-surface-primary border border-border rounded-lg p-3 pr-12 whitespace-pre-wrap break-all" data-testid="commands-dialog-commands">{text}</pre>
              <CopyButton text={text} label={t('copy')} successMessage={t('copied')} sourceRef={ref} className="absolute top-2 right-2" />
            </div>
          </div>
        </div>
        <div className="flex justify-end mt-6">
          <button type="button" onClick={onClose} className="px-4 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white">{t('close')}</button>
        </div>
      </div>
    </div>
  );
}
