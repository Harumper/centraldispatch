// SPDX-License-Identifier: AGPL-3.0-or-later
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { CheckCircleIcon, ExclamationTriangleIcon, ClipboardDocumentIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import type { DomainWizardValues, BlockerCheckResult } from './types';
import { challengeStatus } from './types';
import TxtBlockerPanel from '../TxtBlockerPanel';

interface Props {
  values: DomainWizardValues;
  setValues: (fn: (v: DomainWizardValues) => DomainWizardValues) => void;
  hubZone: string | null | undefined;
  onVerify: () => void;
  verifying: boolean;
}

/**
 * Step 3 — DNS-01 delegation. Every public domain's certificate is issued by
 * the Master with the hub credential, so `_acme-challenge.<domain>` must CNAME
 * to `_acme-challenge.<hub zone>`. Blocking until verified, but skippable
 * ("continue anyway") because DNS propagation can lag.
 */
export default function StepChallenge({ values, setValues, hubZone, onVerify, verifying }: Props) {
  const { t } = useTranslation(['domains']);
  const name = values.domain.name.trim().toLowerCase();
  const status = challengeStatus(values.challenge);
  const result = values.challenge.result;
  const expected = `_acme-challenge.${name} CNAME _acme-challenge.${hubZone || '<hub-zone>'}`;
  const acknowledge = () => setValues((v) => ({ ...v, challenge: { ...v.challenge, acknowledged: true } }));
  const copy = () => { navigator.clipboard?.writeText(expected); toast.success(t('domains:wizard.challenge.copied')); };
  const blocker = values.challenge.blocker ?? { result: null, acknowledged: false };
  const setBlockerResult = (result: BlockerCheckResult) => setValues((v) => ({ ...v, challenge: { ...v.challenge, blocker: { result, acknowledged: false } } }));
  const acknowledgeBlocker = () => setValues((v) => ({ ...v, challenge: { ...v.challenge, blocker: { result: blocker.result, acknowledged: true } } }));
  const blockerBlock = values.options.setupLocalDns && (
    <div className="pt-4 border-t border-border space-y-2">
      <TxtBlockerPanel domainName={name} result={blocker.result} onResult={setBlockerResult} />
      {blocker.result && !blocker.result.ok && !blocker.acknowledged && (
        <button type="button" onClick={acknowledgeBlocker} className="px-4 py-2 bg-surface-tertiary hover:bg-surface-tertiary/70 text-content-primary rounded-lg text-sm">
          {t('domains:blocker.continueAnyway')}
        </button>
      )}
      {blocker.acknowledged && <p className="text-xs text-amber-300">{t('domains:blocker.acknowledged', { label: name.split('.')[0] })}</p>}
    </div>
  );

  if (!hubZone && status === 'idle') {
    return (
      <div role="alert" className="p-4 rounded-lg bg-amber-500/10 border border-amber-500/30 text-sm text-amber-200 space-y-2">
        <p className="flex items-center gap-2"><ExclamationTriangleIcon className="h-5 w-5 shrink-0" />{t('domains:wizard.challenge.noHub')}</p>
        <Link to="/settings" className="underline text-amber-100">{t('domains:wizard.challenge.noHubLink')}</Link>
        {blockerBlock}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-content-secondary">{t('domains:wizard.challenge.intro', { hub: hubZone })}</p>
      <div className="p-4 bg-surface-tertiary rounded-lg">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs text-content-muted">{t('domains:wizard.challenge.cnameLabel')}</span>
          <button type="button" onClick={copy} className="text-xs text-primary-400 hover:text-primary-300 inline-flex items-center gap-1"><ClipboardDocumentIcon className="h-4 w-4" />{t('domains:wizard.challenge.copy')}</button>
        </div>
        <code className="block font-mono text-sm text-content-primary break-all" data-testid="expected-cname">{expected}</code>
      </div>

      <div className="flex items-center gap-3">
        <button type="button" onClick={onVerify} disabled={verifying || !hubZone}
          className="inline-flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg disabled:opacity-50">
          <ArrowPathIcon className={`h-4 w-4 ${verifying ? 'animate-spin' : ''}`} />{verifying ? t('domains:wizard.challenge.verifying') : t('domains:wizard.challenge.verify')}
        </button>
        {(status === 'missing' || status === 'error') && !values.challenge.acknowledged && (
          <button type="button" onClick={acknowledge} className="px-4 py-2 bg-surface-tertiary hover:bg-surface-tertiary/70 text-content-primary rounded-lg text-sm">
            {t('domains:wizard.challenge.continueAnyway')}
          </button>
        )}
      </div>

      {status === 'delegated' && <p role="status" className="flex items-center gap-2 text-sm text-green-300"><CheckCircleIcon className="h-5 w-5" />{t('domains:wizard.challenge.delegated')}</p>}
      {status === 'managed' && <p role="status" className="flex items-center gap-2 text-sm text-green-300"><CheckCircleIcon className="h-5 w-5" />{t('domains:wizard.challenge.managed')}</p>}
      {status === 'missing' && (
        <div role="alert" className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-300">
          <p>{t('domains:wizard.challenge.missing')}</p>
          {result?.foundCname && <p className="text-xs mt-1">{t('domains:wizard.challenge.foundInstead', { found: result.foundCname })}</p>}
          {result?.nameservers.length ? <p className="text-xs mt-1 text-content-muted">NS: {result.nameservers.join(', ')}</p> : null}
        </div>
      )}
      {status === 'error' && <div role="alert" className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-300">{t('domains:wizard.challenge.lookupFailed', { reason: result?.warning })}</div>}
      {status === 'no-hub' && <div role="alert" className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-sm text-amber-200">{t('domains:wizard.challenge.noHub')}</div>}
      {values.challenge.acknowledged && (status === 'missing' || status === 'error') && (
        <p className="text-xs text-amber-300">{t('domains:wizard.challenge.acknowledged')}</p>
      )}
      {result?.warning && status !== 'error' && status !== 'no-hub' && <p className="text-xs text-content-muted">{result.warning}</p>}
      {blockerBlock}
    </div>
  );
}
