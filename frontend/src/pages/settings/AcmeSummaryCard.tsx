// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AcmeStatus } from '../../hooks/useAcmeStatus';

/** Read-only recap of how certificates are issued (settings page). */
export default function AcmeSummaryCard({ status }: { status?: AcmeStatus }) {
  if (!status) return null;
  // A4: the challenge is per domain; the recap shows the DNS-01 emitter state and the mode split.
  const modes = status.certModes;
  const rows: Array<[string, string]> = [
    ['DNS-01 (wildcard)', status.dns01Configured ? 'configured' : 'not configured'],
    ['Domains by mode', modes ? `${modes.DNS_WILDCARD} DNS-01 · ${modes.HTTP_PER_HOST} HTTP-01` : '—'],
    ['Account email', status.email || '—'],
    ['Emission credential', status.credentialName ? `${status.credentialName} · ${status.credentialEndpoint}` : 'not selected'],
    ['Hub zone', status.acmeDelegationZone || 'not configured'],
  ];
  return (
    <dl className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4" data-testid="acme-summary">
      {rows.map(([label, value]) => (
        <div key={label} className="bg-surface-tertiary rounded-lg p-3">
          <dt className="text-xs text-content-muted mb-1">{label}</dt>
          <dd className="text-sm text-content-primary font-mono truncate" title={value}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
