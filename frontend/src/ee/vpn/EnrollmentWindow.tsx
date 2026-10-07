// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * The just-in-time enrollment window: the short command to paste on the machine, the exact
 * script its link serves (inspect before running — there is no secret in it), the window
 * state (expires in ~X min / fetched / expired) and « relaunch » for a new single-use link.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ClipboardDocumentIcon, ExclamationTriangleIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { BTN_SECONDARY } from '../../lib/ui';
import { copyText } from '../../lib/clipboard';
import { linkWarnings, minutesLeft } from './enrollLink';
import type { Enrollment, EnrollWindow } from './vpnApi';

interface Props { enrollment: Enrollment; live?: EnrollWindow | null; onRelaunch: () => void; relaunching: boolean }

export default function EnrollmentWindow({ enrollment, live, onRelaunch, relaunching }: Props) {
  const { t } = useTranslation('vpn');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(id); }, []);
  const left = minutesLeft(enrollment.expiresAt, now);
  // The server's view wins when it is about THIS window (a relaunch replaces it).
  const status = live && live.expiresAt === enrollment.expiresAt ? (live.status === 'PENDING' && left === 0 ? 'EXPIRED' : live.status) : left === 0 ? 'EXPIRED' : 'PENDING';
  const warnings = linkWarnings(enrollment.command);
  return (
    <div className="space-y-4" data-testid="enroll-window">
      <p className="text-sm text-content-secondary">{t('enroll.runIt')}</p>
      <div className="relative">
        <pre className="text-sm font-mono bg-surface-primary border border-border rounded-lg p-3 pr-12 whitespace-pre-wrap break-all" data-testid="remote-command">{enrollment.command}</pre>
        <button type="button" aria-label={t('copy')} className="absolute top-2 right-2 p-2 text-content-secondary hover:text-content-primary" onClick={() => copyText(enrollment.command, t('copied'))}>
          <ClipboardDocumentIcon className="h-5 w-5" />
        </button>
      </div>
      {warnings.map((w) => (
        <p key={w} role="alert" className="flex items-start gap-2 text-sm text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3" data-testid={`enroll-warning-${w}`}>
          <ExclamationTriangleIcon className="h-5 w-5 shrink-0" /><span>{t(`enroll.warning.${w}`)}</span>
        </p>
      ))}
      <details className="text-sm">
        <summary className="cursor-pointer text-content-secondary hover:text-content-primary">{t('enroll.viewScript')}</summary>
        <p className="text-xs text-content-muted mt-2">{t('enroll.scriptHint')}</p>
        <pre className="mt-2 text-xs font-mono bg-surface-primary border border-border rounded-lg p-3 whitespace-pre overflow-x-auto max-h-80" data-testid="enroll-script">{enrollment.script}</pre>
      </details>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm" data-testid="enroll-status">
        <span className={status === 'EXPIRED' ? 'text-red-300' : 'text-content-secondary'}>
          {status === 'PENDING' ? t('enroll.status.PENDING', { count: left }) : t(`enroll.status.${status}`)}
        </span>
        {status !== 'PENDING' && (
          <button type="button" className={`${BTN_SECONDARY} inline-flex items-center gap-1.5`} onClick={onRelaunch} disabled={relaunching}>
            <ArrowPathIcon className={`h-4 w-4 ${relaunching ? 'animate-spin' : ''}`} />{t('enroll.relaunch')}
          </button>
        )}
      </div>
    </div>
  );
}
