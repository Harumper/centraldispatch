// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * The throwaway-enrollment script (v2). Recommended: run it as a file or through the encoded line
 * — both in their own shell, so an error never closes the user's. Advanced: the block-by-block
 * rendering (server-side, enrollBlocks.ts), safe to paste — never closes the shell — in a
 * dedicated root shell (step 0: sudo -s). It carries a 10-min, single-use identity; the machine's
 * real key is generated on the machine and never leaves it.
 */
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldExclamationIcon, ArrowDownTrayIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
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

function BlockByBlock({ blocks }: { blocks: string }) {
  const { t } = useTranslation('vpn');
  return (
    <details className="text-sm" data-testid="throwaway-blocks">
      <summary className="cursor-pointer text-content-secondary hover:text-content-primary">{t('throwaway.advanced')}</summary>
      <div role="note" className="mt-3 flex items-start gap-2 text-sm text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3" data-testid="throwaway-step0">
        <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />
        <span>{t('throwaway.step0Title')} <code className="font-mono font-semibold text-content-primary">sudo -s</code> — {t('throwaway.step0')}</span>
      </div>
      <p className="text-xs text-content-muted mt-2 mb-2">{t('throwaway.blocksHint')}</p>
      <ol className="space-y-3">
        {scriptBlocks(blocks).map((b) => (
          <li key={b.n} className="space-y-1">
            <p className="text-sm text-content-secondary">{b.n}. {b.title}</p>
            <Copyable text={b.text} testId={`throwaway-block-${b.n}`} label={t('throwaway.copyBlock', { n: b.n })} maxH="max-h-60" />
          </li>
        ))}
      </ol>
    </details>
  );
}

export default function ThrowawayScript({ session }: { session: ThrowawaySession }) {
  const { t } = useTranslation('vpn');
  return (
    <div className="space-y-3" data-testid="throwaway-script">
      <p className="text-sm text-content-secondary">{t('throwaway.runIt', { file: session.fileName })}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={`${BTN_SECONDARY} inline-flex items-center gap-1.5`} onClick={() => downloadScript(session.script, session.fileName)} data-testid="throwaway-download">
          <ArrowDownTrayIcon className="h-4 w-4" />{t('throwaway.download', { file: session.fileName })}
        </button>
        <code className="text-sm font-mono text-content-primary">sudo sh {session.fileName}</code>
      </div>
      <p className="text-sm text-content-secondary">{t('throwaway.oneLine')}</p>
      <Copyable text={session.command} testId="throwaway-command" label={t('throwaway.copyCommand')} wrap maxH="max-h-32" />
      <p className="flex items-start gap-2 text-xs text-content-muted">
        <ShieldExclamationIcon className="h-4 w-4 shrink-0" /><span>{t('throwaway.secretHint')}</span>
      </p>
      <details className="text-sm">
        <summary className="cursor-pointer text-content-secondary hover:text-content-primary">{t('throwaway.viewScript')}</summary>
        <p className="text-xs text-content-muted mt-2 mb-2">{t('throwaway.viewScriptHint')}</p>
        <Copyable text={session.script} testId="throwaway-script-body" label={t('throwaway.copyAll')} />
      </details>
      <BlockByBlock blocks={session.blocks} />
    </div>
  );
}
