// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { dnsApi, settingsApi } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import TxtBlockerPanel from './TxtBlockerPanel';
import DnsRecordsSection from './DnsRecordsSection';
import { GlobeAltIcon, ArrowTopRightOnSquareIcon, CheckCircleIcon, BoltIcon } from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import type { Domain } from '../../types';

interface ZoneCheck {
  /** The name has a local suffix (.lan, .local…): no public zone, no TXT blocker needed. */
  isLocalSuffix?: boolean;
  exists: boolean;
}

interface DnsTabProps {
  domain: Domain;
}

/**
 * Split-DNS S5: the tab is a toggled "internal resolution" section. Zone exists →
 * toggle on and deployed (zone card, S1 TXT blocker, records). No zone → the toggle
 * is off and the section stays discreet; switching it on reveals the setup form
 * (Setup creates the zone → the domain becomes localZone, S2). Switching it off
 * with a zone = removing the zone (confirmed).
 */
export default function DnsTab({ domain }: DnsTabProps) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const zone = domain.name;
  const technitiumUrl = `http://${window.location.hostname}:23080`;

  const [wanted, setWanted] = useState<boolean | null>(null);
  const [setupTargetIp, setSetupTargetIp] = useState('');
  // Split-DNS S2: default the wildcard target to the configured Traefik LAN IP.
  const { data: appSettings } = useQuery<{ localDnsTargetIp?: string | null }>({
    queryKey: ['app-settings'],
    queryFn: () => settingsApi.getSettings().then((r: AxiosResponse) => r.data),
  });
  useEffect(() => { if (appSettings?.localDnsTargetIp) setSetupTargetIp((cur) => cur || appSettings.localDnsTargetIp!); }, [appSettings]);

  const { data: check } = useQuery<ZoneCheck>({
    queryKey: ['dns-zone-check', zone],
    queryFn: () => dnsApi.checkLocal(zone).then((r: AxiosResponse) => r.data),
  });
  const zoneExists = !!check?.exists;
  // The zone is the source of truth: it forces the toggle on; the user's wish only matters without a zone.
  const enabled = zoneExists || wanted === true;

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['dns-zone-check', zone] });
    qc.invalidateQueries({ queryKey: ['dns-records', zone] });
    qc.invalidateQueries({ queryKey: ['domains'] });
    qc.invalidateQueries({ queryKey: ['domain', domain.id] });
  };

  const setupMut = useMutation({
    mutationFn: (serverIp?: string) => dnsApi.setupLocal(zone, serverIp),
    onSuccess: () => { toast.success('Local zone created with wildcard record'); invalidate(); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || 'Failed to set up local DNS'),
  });

  const removeZoneMut = useMutation({
    mutationFn: () => dnsApi.removeLocal(zone),
    onSuccess: () => { toast.success('Local zone removed'); setWanted(false); invalidate(); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || 'Failed to remove zone'),
  });

  const handleRemoveZone = async () => {
    if (await confirm({
      title: 'Remove local zone',
      message: `Delete the entire ${zone} zone from the internal DNS server? This stops local resolution for this domain.`,
      confirmLabel: 'Remove',
      variant: 'danger',
    })) removeZoneMut.mutate();
  };

  const onToggle = (next: boolean) => {
    if (!next && zoneExists) { void handleRemoveZone(); return; }
    setWanted(next);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <GlobeAltIcon className="h-6 w-6 text-primary-400" />
          <div>
            <h2 className="text-lg font-semibold text-content-primary">Local DNS (Technitium)</h2>
            <p className="text-sm text-content-secondary">
              Records that resolve <span className="font-mono">{zone}</span> on your LAN
            </p>
          </div>
        </div>
        <a href={technitiumUrl} target="_blank" rel="noreferrer"
          className="flex items-center gap-2 px-3 py-2 text-sm bg-surface-tertiary hover:bg-surface-tertiary/80 text-content-primary rounded-lg">
          Technitium UI <ArrowTopRightOnSquareIcon className="h-4 w-4" />
        </a>
      </div>

      {/* Toggle: internal resolution wanted for this domain */}
      <label className={`flex items-center justify-between p-4 rounded-lg border cursor-pointer ${enabled ? 'bg-green-500/10 border-green-500/30' : 'bg-surface-tertiary/30 border-border'}`}>
        <div className="flex items-center gap-3">
          {enabled ? <CheckCircleIcon className="h-6 w-6 text-green-400 flex-shrink-0" /> : <BoltIcon className="h-6 w-6 text-content-muted flex-shrink-0" />}
          <div>
            <div className="text-content-primary font-medium">Internal resolution (local DNS)</div>
            <div className="text-sm text-content-secondary">
              {zoneExists
                ? 'This domain is resolved by the internal Technitium DNS.'
                : enabled
                  ? 'Set the wildcard target below and create the zone to start resolving this domain locally.'
                  : 'Off — this domain is only resolved publicly. Turn on to serve it on your LAN through Technitium.'}
            </div>
          </div>
        </div>
        <input type="checkbox" role="switch" aria-label="Internal resolution (local DNS)" checked={enabled}
          onChange={(e) => onToggle(e.target.checked)} disabled={removeZoneMut.isPending}
          className="h-5 w-5 rounded bg-surface-tertiary border-border-secondary text-primary-500 focus:ring-primary-500" />
      </label>

      {enabled && !zoneExists && (
        <div className="p-4 rounded-lg border bg-amber-500/10 border-amber-500/30">
          <div className="flex items-end gap-3">
            <div className="flex-1">
              <label className="block text-xs text-content-secondary mb-1 uppercase tracking-wide" htmlFor="dns-target-ip">Target IP</label>
              <input id="dns-target-ip" type="text" value={setupTargetIp} onChange={(e) => setSetupTargetIp(e.target.value)}
                placeholder="e.g. 10.0.20.10 (Traefik instance LAN IP)"
                className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:outline-none focus:border-primary-500" />
              <p className="text-xs text-content-muted mt-1">
                IP that the wildcard A record will resolve to (typically your Traefik instance). Leave empty to use the server default.
              </p>
            </div>
            <button onClick={() => setupMut.mutate(setupTargetIp.trim() || undefined)} disabled={setupMut.isPending}
              className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-500 text-white rounded-lg disabled:opacity-50 flex-shrink-0">
              <BoltIcon className="h-4 w-4" />
              {setupMut.isPending ? 'Creating…' : 'Setup local resolution'}
            </button>
          </div>
        </div>
      )}

      {/* Split-DNS S1: a public sub-domain resolved locally needs the wildcard-cascade TXT blocker at the provider. */}
      {zoneExists && !check?.isLocalSuffix && <TxtBlockerPanel domainName={zone} />}

      {zoneExists && <DnsRecordsSection zone={zone} onRemoveZone={handleRemoveZone} />}
    </div>
  );
}
