// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * The throwaway-enrollment script (v2), laid out in eight commented blocks: save it as a file
 * and run it, copy it whole into a root shell, or run it block by block in ONE root shell. The
 * same script as one encoded line stays available. It carries a 10-min, single-use identity —
 * the machine's real key is generated on the machine and never leaves it.
 */
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldExclamationIcon, ArrowDownTrayIcon } from '@heroicons/react/24/outline';
import CopyButton from '../../components/CopyButton';
import { BTN_SECONDARY } from '../../lib/ui';
import { scriptBlocks, downloadScript } from './scriptBlocks';
import type { ThrowawaySession } from './vpnApi';

const PRE = 'text-sm leading-relaxed font-mono text-content-primary bg-surface-primary border border-border rounded-lg p-3 pr-12';

function Copyable({ text, testId, label, wrap, maxH = 'max-h-[28rem]' }: { text: string; testId: string; label: string; wrap?: boolean; maxH?: string }) {
  const { t } = useTranslation('vpn');
  const ref = useRef<HTMLPreElement>(null);
  return (
    <div className="relative">
      <pre ref={ref} className={`${PRE} ${maxH} ${wrap ? 'whitespace-pre-wrap break-all overflow-y-auto' : 'whitespace-pre overflow-auto'}`} data-testid={testId}>{text}</pre>
      <CopyButton text={text} label={label} successMessage={t('copied')} sourceRef={ref} className="absolute top-2 right-2" />
    </div>
  );
}

export default function ThrowawayScript({ session }: { session: ThrowawaySession }) {
  const { t } = useTranslation('vpn');
  const blocks = scriptBlocks(session.script);
  return (
    <div className="space-y-3" data-testid="throwaway-script">
      <p className="text-sm text-content-secondary">{t('throwaway.runIt', { file: session.fileName })}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={`${BTN_SECONDARY} inline-flex items-center gap-1.5`} onClick={() => downloadScript(session.script, session.fileName)} data-testid="throwaway-download">
          <ArrowDownTrayIcon className="h-4 w-4" />{t('throwaway.download', { file: session.fileName })}
        </button>
        <code className="text-sm font-mono text-content-primary">sudo sh {session.fileName}</code>
      </div>
      <Copyable text={session.script} testId="throwaway-script-body" label={t('throwaway.copyAll')} />
      <p className="flex items-start gap-2 text-xs text-content-muted">
        <ShieldExclamationIcon className="h-4 w-4 shrink-0" /><span>{t('throwaway.secretHint')}</span>
      </p>
      <details className="text-sm" data-testid="throwaway-blocks">
        <summary className="cursor-pointer text-content-secondary hover:text-content-primary">{t('throwaway.blocks')}</summary>
        <p className="text-xs text-content-muted mt-2 mb-2">{t('throwaway.blocksHint')}</p>
        <ol className="space-y-3">
          {blocks.map((b) => (
            <li key={b.n} className="space-y-1">
              <p className="text-sm text-content-secondary">{b.n}. {b.title}</p>
              <Copyable text={b.text} testId={`throwaway-block-${b.n}`} label={t('throwaway.copyBlock', { n: b.n })} maxH="max-h-60" />
            </li>
          ))}
        </ol>
      </details>
      <details className="text-sm">
        <summary className="cursor-pointer text-content-secondary hover:text-content-primary">{t('throwaway.oneLine')}</summary>
        <p className="text-xs text-content-muted mt-2 mb-2">{t('throwaway.oneLineHint')}</p>
        <Copyable text={session.command} testId="throwaway-command" label={t('throwaway.copyCommand')} wrap maxH="max-h-40" />
      </details>
    </div>
  );
}
