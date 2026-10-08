// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import type { AxiosResponse } from 'axios';
import { CheckCircleIcon, XCircleIcon, ExclamationTriangleIcon, ClipboardDocumentIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { domainApi } from '../../services/api';
import { getApiErrorMessage } from '../../lib/apiError';
import { copyText } from '../../lib/clipboard';
import type { BlockerCheckResult } from './wizard/types';

/** Value the doc recommends; any TXT works, its presence is what blocks the cascade. */
export const BLOCKER_TXT_VALUE = 'Reserved for local resolution only - see internal Technitium DNS';

interface Props {
  domainName: string;
  /** Controlled mode (wizard draft): result kept by the parent. Uncontrolled otherwise (DNS tab). */
  result?: BlockerCheckResult | null;
  onResult?: (r: BlockerCheckResult) => void;
}

const split = (name: string) => { const [label, ...rest] = name.trim().toLowerCase().split('.'); return { label, zone: rest.join('.') }; };
const OUTCOME_CLS = { nxdomain: 'text-green-300', leaks: 'text-red-300', error: 'text-amber-300' } as const;

/**
 * Split-DNS S1 — guides the operator to create the TXT blocker at the DNS
 * provider (copyable fields, like the `_acme-challenge` CNAME) and verifies it:
 * TXT present on the authoritative NS, probe sub-subdomain NXDOMAIN on the
 * authoritative NS and on each public resolver, reported separately.
 */
export default function TxtBlockerPanel({ domainName, result: controlled, onResult }: Props) {
  const { t } = useTranslation(['domains']);
  const [own, setOwn] = useState<BlockerCheckResult | null>(null);
  const result = controlled !== undefined ? controlled : own;
  const guess = split(domainName);
  const label = result?.label ?? guess.label;
  const zone = result?.parentZone ?? guess.zone;

  const verify = useMutation({
    mutationFn: () => domainApi.checkBlocker(domainName.trim().toLowerCase()).then((r: AxiosResponse<BlockerCheckResult>) => r.data),
    onSuccess: (r) => { setOwn(r); onResult?.(r); },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, t('domains:blocker.verifyFailed'))),
  });
  const copy = (v: string) => { void copyText(v, t('domains:blocker.copied')); };
  const Outcome = ({ label: l, outcome }: { label: string; outcome: 'nxdomain' | 'leaks' | 'error' }) => (
    <li className="flex items-center justify-between gap-3 text-sm">
      <span className="text-content-secondary">{l}</span>
      <span className={`font-medium ${OUTCOME_CLS[outcome]}`}>{t(`domains:blocker.${outcome}`)}</span>
    </li>
  );

  return (
    <div className="space-y-4 p-4 rounded-lg border border-border bg-surface-tertiary/40" data-testid="txt-blocker">
      <div>
        <h4 className="text-sm font-semibold text-content-primary">{t('domains:blocker.title')}</h4>
        <p className="text-xs text-content-muted mt-1">{t('domains:blocker.intro', { zone, label })}</p>
      </div>
      <dl className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {([[t('domains:blocker.fieldSubdomain'), label], [t('domains:blocker.fieldType'), 'TXT'], [t('domains:blocker.fieldValue'), BLOCKER_TXT_VALUE]] as const).map(([k, v]) => (
          <div key={k} className="p-3 bg-surface-secondary rounded-lg">
            <dt className="text-xs text-content-muted mb-1 flex items-center justify-between">
              {k}
              <button type="button" onClick={() => copy(v)} className="text-primary-400 hover:text-primary-300" aria-label={`${t('domains:blocker.copy')} ${k}`}><ClipboardDocumentIcon className="h-4 w-4" /></button>
            </dt>
            <dd className="font-mono text-sm text-content-primary break-all">{v}</dd>
          </div>
        ))}
      </dl>

      <div className="flex items-center gap-3">
        <button type="button" onClick={() => verify.mutate()} disabled={verify.isPending}
          className="inline-flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg disabled:opacity-50 text-sm">
          <ArrowPathIcon className={`h-4 w-4 ${verify.isPending ? 'animate-spin' : ''}`} />{verify.isPending ? t('domains:blocker.verifying') : t('domains:blocker.verify')}
        </button>
      </div>

      {result && (
        <div className="space-y-2" data-testid="txt-blocker-result">
          <p className={`flex items-center gap-2 text-sm ${result.txtPresent ? 'text-green-300' : 'text-red-300'}`}>
            {result.txtPresent ? <CheckCircleIcon className="h-5 w-5" /> : <XCircleIcon className="h-5 w-5" />}
            {result.txtPresent ? t('domains:blocker.txtPresent') : t('domains:blocker.txtMissing', { label })}
            {result.txtValue && <span className="font-mono text-xs text-content-muted truncate">“{result.txtValue}”</span>}
          </p>
          <ul className="space-y-1 pl-1">
            <Outcome label={t('domains:blocker.authoritative')} outcome={result.cascadeAuthoritative} />
            {result.cascadePublic.map((p) => <Outcome key={p.resolver} label={t('domains:blocker.public', { resolver: p.resolver })} outcome={p.result} />)}
          </ul>
          {result.ok
            ? <p role="status" className="text-sm text-green-300">{t('domains:blocker.allGood', { label })}</p>
            : (result.cascadePublic.some(p => p.result === 'leaks') || result.cascadeAuthoritative === 'leaks')
              ? <p role="alert" className="flex items-start gap-2 text-sm text-red-300"><ExclamationTriangleIcon className="h-5 w-5 shrink-0" />{t('domains:blocker.leakHint', { label })}</p>
              : null}
          {result.warning && <p className="text-xs text-content-muted">{result.warning}</p>}
        </div>
      )}
    </div>
  );
}
