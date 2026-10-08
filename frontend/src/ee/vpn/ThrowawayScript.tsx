// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * The throwaway-enrollment script (v2): one paste-safe line to run on the machine, and the
 * readable script it decodes to (inspect, or copy it as a file). It carries a 10-min, single-use
 * identity — the machine's real key is generated on the machine and never leaves it.
 */
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldExclamationIcon } from '@heroicons/react/24/outline';
import CopyButton from '../../components/CopyButton';
import type { ThrowawaySession } from './vpnApi';

function Copyable({ text, testId, label, wrap }: { text: string; testId: string; label: string; wrap: boolean }) {
  const { t } = useTranslation('vpn');
  const ref = useRef<HTMLPreElement>(null);
  return (
    <div className="relative">
      <pre ref={ref} className={`text-sm leading-relaxed font-mono text-content-primary bg-surface-primary border border-border rounded-lg p-3 pr-12 ${wrap ? 'whitespace-pre-wrap break-all max-h-40 overflow-y-auto' : 'whitespace-pre overflow-x-auto max-h-[28rem]'}`} data-testid={testId}>{text}</pre>
      <CopyButton text={text} label={label} successMessage={t('copied')} sourceRef={ref} className="absolute top-2 right-2" />
    </div>
  );
}

export default function ThrowawayScript({ session }: { session: ThrowawaySession }) {
  const { t } = useTranslation('vpn');
  return (
    <div className="space-y-3" data-testid="throwaway-script">
      <p className="text-sm text-content-secondary">{t('throwaway.runIt')}</p>
      <Copyable text={session.command} testId="throwaway-command" label={t('throwaway.copyCommand')} wrap />
      <p className="flex items-start gap-2 text-xs text-content-muted">
        <ShieldExclamationIcon className="h-4 w-4 shrink-0" /><span>{t('throwaway.secretHint')}</span>
      </p>
      <details className="text-sm">
        <summary className="cursor-pointer text-content-secondary hover:text-content-primary">{t('throwaway.viewScript')}</summary>
        <p className="text-xs text-content-muted mt-2 mb-2">{t('throwaway.scriptHint')}</p>
        <Copyable text={session.script} testId="throwaway-script-body" label={t('throwaway.copyScript')} wrap={false} />
      </details>
    </div>
  );
}
