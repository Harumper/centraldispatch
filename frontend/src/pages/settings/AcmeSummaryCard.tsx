import type { AcmeStatus } from '../../hooks/useAcmeStatus';

/** Read-only recap of how certificates are issued (settings page). */
export default function AcmeSummaryCard({ status }: { status?: AcmeStatus }) {
  if (!status) return null;
  const rows: Array<[string, string]> = [
    ['Challenge', status.challengeType === 'DNS' ? `DNS-01 (${status.dnsProvider || 'no provider'})` : 'HTTP-01 (port 80)'],
    ['Account email', status.email || '—'],
  ];
  if (status.challengeType === 'DNS' && status.dnsProvider === 'OVH') {
    rows.push(['Emission credential', status.credentialName ? `${status.credentialName} · ${status.credentialEndpoint}` : 'not selected']);
    rows.push(['Hub zone', status.acmeDelegationZone || 'not configured']);
  }
  return (
    <dl className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4" data-testid="acme-summary">
      {rows.map(([label, value]) => (
        <div key={label} className="bg-surface-tertiary rounded-lg p-3">
          <dt className="text-xs text-content-muted mb-1">{label}</dt>
          <dd className="text-sm text-content-primary font-mono truncate" title={value}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
