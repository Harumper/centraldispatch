// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Multi-provider L3 — how a DNS_WILDCARD domain gets its certificate:
 *  - hub delegation (default): the Master issues it with the hub credential, CNAME needed;
 *  - direct issuance: the domain issues with its OWN credential (OVH or Cloudflare), no CNAME,
 *    the zone must be in that account ("Check the zone" asks the API).
 * Hidden for HTTP_PER_HOST (no DNS credential) and for internally-resolved domains (hub forced).
 * The three credential notions (hub / emission / DynHost) are named explicitly to avoid confusion.
 */
import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CheckCircleIcon, ExclamationTriangleIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { Link } from 'react-router-dom';
import { ovhApi, domainApi } from '../../services/api';
import { DNS_CREDENTIALS_PATH } from '../../lib/dnsCredentialsPaths';
import type { OvhCredential, CertMode } from '../../types/models';

export interface DirectZoneCheck { name: string; mode: 'direct'; provider: string; zone: string | null; inAccount: boolean; warning: string | null }

interface Props {
  domainName: string;
  certMode: CertMode;
  locked?: boolean;
  /** '' = hub delegation; otherwise the emission credential id. */
  value: string;
  onChange: (acmeCredentialId: string) => void;
  idPrefix?: string;
  /** The TLS home's form: two cards side by side, the credential notions folded under « Learn more ». */
  compact?: boolean;
  /** Said under « Verify the zone » when it sits in a form saved at once: it acts now, apart from that save. */
  immediateHint?: string;
}

const radio = 'mt-1 text-primary-500 bg-surface-tertiary border-border-secondary';
const card = (active: boolean) => `flex items-start gap-3 p-3 rounded-lg border cursor-pointer ${active ? 'border-primary-500 bg-primary-500/10' : 'border-border-secondary bg-surface-tertiary/50 hover:border-primary-500/50'}`;

export default function IssuanceModeSelector({ domainName, certMode, locked = false, value, onChange, idPrefix = 'issuance', compact = false, immediateHint }: Props) {
  const { t } = useTranslation(['domains']);
  const { data: credentials } = useQuery<OvhCredential[]>({ queryKey: ['ovh-credentials'], queryFn: () => ovhApi.getCredentials().then((r) => r.data) });
  const [check, setCheck] = useState<DirectZoneCheck | null>(null);
  const verify = useMutation({
    mutationFn: () => domainApi.checkDelegation(domainName.trim().toLowerCase(), value).then((r: { data: DirectZoneCheck }) => r.data),
    onSuccess: setCheck,
  });
  if (certMode === 'HTTP_PER_HOST') return <p className="text-xs text-content-muted" data-testid="issuance-hidden">{t('domains:issuance.notForPerHost')}</p>;
  if (locked) return <p className="text-xs text-content-muted" data-testid="issuance-hidden">{t('domains:issuance.lockedInternal')}</p>;
  const direct = value !== '';
  const selected = credentials?.find((c) => c.id === value);
  return (
    <fieldset className="space-y-2" data-testid="issuance-selector">
      <legend className="text-sm text-content-secondary mb-1">{t('domains:issuance.label')}</legend>
      <div className={compact ? 'grid gap-2 md:grid-cols-2' : 'space-y-2'}>
        <label className={card(!direct)}>
          <input type="radio" name={`${idPrefix}-mode`} className={radio} checked={!direct} onChange={() => { onChange(''); setCheck(null); }} />
          <span className="min-w-0"><span className="block text-content-primary font-medium">{t('domains:issuance.hub.name')}</span><span className="block text-xs text-content-muted">{t('domains:issuance.hub.desc')}</span></span>
        </label>
        <label className={card(direct)}>
          <input type="radio" name={`${idPrefix}-mode`} className={radio} checked={direct} onChange={() => onChange(credentials?.[0]?.id ?? ' ')} data-testid="issuance-direct" />
          <span className="min-w-0"><span className="block text-content-primary font-medium">{t('domains:issuance.direct.name')}</span><span className="block text-xs text-content-muted">{t('domains:issuance.direct.desc')}</span></span>
        </label>
      </div>
      {direct && (
        <div className="pl-7 space-y-2">
          <label className="block text-xs text-content-secondary" htmlFor={`${idPrefix}-credential`}>{t('domains:issuance.credential')}</label>
          <div className="flex gap-2">
            <select id={`${idPrefix}-credential`} value={selected ? value : ''} onChange={(e) => { onChange(e.target.value || ' '); setCheck(null); }}
              className="flex-1 px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm">
              <option value="">{t('domains:issuance.selectCredential')}</option>
              {credentials?.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.provider === 'CLOUDFLARE' ? 'Cloudflare' : `OVH · ${c.endpoint ?? 'ovh-eu'}`})</option>)}
            </select>
            <button type="button" onClick={() => verify.mutate()} disabled={!selected || !domainName.trim() || verify.isPending}
              title={!selected ? t('domains:issuance.verifyNeedsCredential') : undefined} data-testid={`${idPrefix}-verify`}
              className={`inline-flex items-center gap-1 px-3 py-2 rounded-lg text-sm disabled:opacity-50 ${immediateHint ? 'border border-border-secondary bg-surface-tertiary text-content-primary hover:border-primary-500' : 'bg-primary-700 hover:bg-primary-800 text-white'}`}>
              <ArrowPathIcon className={`h-4 w-4 ${verify.isPending ? 'animate-spin' : ''}`} />{verify.isPending ? t('domains:issuance.checking') : t('domains:issuance.verifyZone')}
            </button>
          </div>
          {immediateHint && <p className="text-xs text-content-muted" data-testid={`${idPrefix}-immediate`}>{immediateHint}</p>}
          {compact && <Link to={DNS_CREDENTIALS_PATH} className="inline-block text-xs text-link hover:text-link-hover" data-testid={`${idPrefix}-manage-credentials`}>{t('domains:issuance.manageCredentials')} →</Link>}
          {credentials && credentials.length === 0 && <p className="text-xs text-warning">{t('domains:issuance.noCredentials')}</p>}
          {check && check.inAccount && <p role="status" className="flex items-center gap-1 text-xs text-success"><CheckCircleIcon className="h-4 w-4" />{t('domains:issuance.zoneOk', { zone: check.zone, provider: check.provider })}</p>}
          {check && !check.inAccount && <p role="alert" className="flex items-center gap-1 text-xs text-warning"><ExclamationTriangleIcon className="h-4 w-4" />{t('domains:issuance.zoneMissing', { warning: check.warning ?? '' })}</p>}
          {verify.isError && <p role="alert" className="text-xs text-danger">{t('domains:issuance.zoneFailed')}</p>}
        </div>
      )}
      {compact ? (
        <details className="text-xs text-content-secondary" data-testid={`${idPrefix}-more`}>
          <summary className="cursor-pointer text-link hover:text-link-hover">{t('domains:certMode.learnMore')}</summary>
          <p className="mt-1 text-content-muted">{t('domains:issuance.notions')}</p>
        </details>
      ) : <p className="text-[0.6875rem] text-content-muted">{t('domains:issuance.notions')}</p>}
    </fieldset>
  );
}
