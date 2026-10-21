// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * WAF list, form B — a domain of an internal Dispatcher that cannot get a WAF now (lib/wafEligibility): NOT editable
 * here, its reason said ahead (instead of a 409 on Save) and the way to fix it — its Termination tab in the TLS home,
 * where the termination is managed (one page per subject). The server stays the judge.
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { GlobeAltIcon, LockClosedIcon } from '@heroicons/react/24/outline';
import type { WafBlock } from '../../lib/wafEligibility';
import { tlsDomainPath } from '../../lib/tlsLinks';

export default function WafBlockedLine({ domain, block }: { domain: { id: string; name: string }; block: WafBlock }) {
  const { t } = useTranslation('waf');
  const reason = block.kind === 'terminates' ? t('overview.blocked.terminates') : t('overview.blocked.conflict', { domains: block.with.join(', ') });
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-1 pl-6 text-sm" data-testid="waf-blocked-line" data-block={block.kind}>
      <span className="flex items-center gap-1.5 min-w-0 font-mono text-content-secondary">
        <GlobeAltIcon className="h-3.5 w-3.5 flex-shrink-0 text-content-muted" /><span className="truncate">{domain.name}</span>
      </span>
      <span className="flex items-center gap-1 text-xs text-warning min-w-0 flex-1"><LockClosedIcon className="h-3.5 w-3.5 flex-shrink-0" />{reason}</span>
      <Link to={`${tlsDomainPath(domain.id)}?tab=termination`} className="text-xs text-link hover:text-link-hover whitespace-nowrap" data-testid="waf-blocked-fix">{t('overview.blocked.fix')}</Link>
    </li>
  );
}
