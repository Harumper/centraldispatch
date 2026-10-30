// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The Termination section's frame (recon of 24/10): « Where TLS ends » is axis A ONLY — where the public TLS is decrypted
 * (Master or Dispatcher). The hop to the backend (VPN, TLS to the backend) is set per service / junction, its state
 * read in the Diagnostic tab reached from here. A VPN backend is already encrypted by the tunnel whatever the termination (the code ties
 * nothing between them). The Dispatcher is the exception: when the private key must not exist on the Master.
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { tlsDomainPath } from '../../lib/tlsLinks';

type Target = 'diagnostic'; // lot IA-1a: Transit + Backends are ONE tab, Diagnostic
interface Props { domainId: string; canMove: boolean; onOpenTab?: (tab: Target) => void }

export default function TerminationGuide({ domainId, canMove, onOpenTab }: Props) {
  const { t } = useTranslation('certificates');
  const go = (tab: Target) => (onOpenTab
    ? <button type="button" onClick={() => onOpenTab(tab)} className="text-link hover:text-link-hover underline" data-testid={`termination-guide-${tab}`}>{t(`house.axisA.guide.open.${tab}`)}</button>
    : <Link to={`${tlsDomainPath(domainId)}?tab=${tab}`} className="text-link hover:text-link-hover underline" data-testid={`termination-guide-${tab}`}>{t(`house.axisA.guide.open.${tab}`)}</Link>);
  return (
    <ul className="space-y-1.5 rounded-lg border border-border bg-surface-tertiary/40 px-4 py-3 text-xs text-content-secondary" data-testid="termination-guide">
      <li data-testid="termination-guide-axis-b">{t('house.axisA.guide.axisB')} {go('diagnostic')}</li>
      <li data-testid="termination-guide-vpn">{t('house.axisA.guide.vpn')}</li>
      {canMove && <li data-testid="termination-guide-dispatcher">{t('house.axisA.guide.dispatcher')}</li>}
    </ul>
  );
}
