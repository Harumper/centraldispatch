// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ExclamationTriangleIcon, KeyIcon } from '@heroicons/react/24/outline';
import { settingsApi, ovhApi } from '../../services/api';
import { getApiErrorMessage } from '../../lib/apiError';
import type { OvhCredential, AppSettings } from '../../types/models';

interface AcmeHubSettingsProps { appSettings?: AppSettings }

const inputClass = 'w-full bg-surface-tertiary border border-border-secondary rounded-lg px-4 py-2 text-content-primary focus:ring-2 focus:ring-primary-500';

/**
 * Lot 2 ACME — the EMISSION credential and the hub zone, always shown in
 * DNS mode. This credential's provider variables are injected into the Master and issue
 * every certificate; the hub zone is where the `_acme-challenge` CNAME
 * delegations point. Both are baked into the Master container: a change takes
 * effect only after it is redeployed.
 */
export default function AcmeHubSettings({ appSettings }: AcmeHubSettingsProps) {
  const queryClient = useQueryClient();
  const [credentialId, setCredentialId] = useState('');
  const [zone, setZone] = useState('');
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!appSettings || dirty) return;
    setCredentialId(appSettings.acmeCredentialId || '');
    setZone(appSettings.acmeDelegationZone || '');
  }, [appSettings, dirty]);

  const { data: credentials } = useQuery<OvhCredential[]>({
    queryKey: ['ovh-credentials'],
    queryFn: () => ovhApi.getCredentials().then((res) => res.data),
  });
  // Zones of the selected credential, offered as suggestions for the hub zone.
  const { data: zones } = useQuery<string[]>({
    queryKey: ['ovh-credential-zones', credentialId],
    queryFn: () => ovhApi.listDomains(credentialId).then((res) => res.data),
    enabled: !!credentialId,
    retry: false,
  });

  const save = useMutation({
    mutationFn: () => settingsApi.updateSettings({ acmeCredentialId: credentialId || null, acmeDelegationZone: zone.trim() }),
    onSuccess: (res) => {
      const verification = (res.data as { zoneVerification?: { status: string; reason?: string } }).zoneVerification;
      if (verification?.status === 'unverified') {
        toast(`Saved, but the hub zone could not be verified against the DNS provider (${verification.reason}). Check it manually.`, { icon: '⚠️', duration: 8000 });
      } else {
        toast.success('ACME emission settings saved — redeploy the Master to apply');
      }
      setDirty(false);
      queryClient.invalidateQueries({ queryKey: ['app-settings'] });
      queryClient.invalidateQueries({ queryKey: ['acme-status'] });
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, 'Failed to save ACME emission settings')),
  });

  const selected = credentials?.find((c) => c.id === credentialId);
  const changed = credentialId !== (appSettings?.acmeCredentialId || '') || zone.trim() !== (appSettings?.acmeDelegationZone || '');

  return (
    <div className="bg-surface-tertiary/50 rounded-lg p-4 space-y-4" data-testid="acme-hub-settings">
      <div>
        <label className="block text-sm text-content-secondary mb-1 flex items-center" htmlFor="acme-credential">
          <KeyIcon className="h-4 w-4 mr-1" />Emission credential (hub account)
        </label>
        <p className="text-xs text-content-muted mb-2">
          This credential is injected into the Master and issues the certificates of <strong>every</strong> domain it routes.
          It must be the DNS account (OVH or Cloudflare) of the hub zone that receives the <code>_acme-challenge</code> delegations.
        </p>
        <select id="acme-credential" value={credentialId} className={inputClass}
          onChange={(e) => { setCredentialId(e.target.value); setDirty(true); }}>
          <option value="">Select the emission credential…</option>
          {/* L2: any provider can be the hub — its lego variables are injected into the emitter. */}
          {credentials?.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.provider === 'CLOUDFLARE' ? 'Cloudflare' : c.endpoint ?? 'ovh-eu'})</option>)}
        </select>
        {(!credentials || credentials.length === 0) && (
          <p className="text-xs text-yellow-400 mt-1">No DNS credentials configured. Add one in the DNS Credentials page.</p>
        )}
      </div>

      <div>
        <label className="block text-sm text-content-secondary mb-1" htmlFor="acme-zone">Hub zone (delegation target)</label>
        <p className="text-xs text-content-muted mb-2">
          Public domains delegate with <code>_acme-challenge.&lt;domain&gt; CNAME _acme-challenge.&lt;hub zone&gt;</code>.
          Saving checks the zone exists in the credential&apos;s account, not that it is the right one.
        </p>
        <input id="acme-zone" type="text" value={zone} list="acme-zone-suggestions" placeholder="hub.example.com" className={inputClass}
          onChange={(e) => { setZone(e.target.value); setDirty(true); }} disabled={!credentialId} />
        <datalist id="acme-zone-suggestions">{zones?.map((z) => <option key={z} value={z} />)}</datalist>
      </div>

      {changed && (
        <div role="alert" className="flex items-start gap-2 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3">
          <ExclamationTriangleIcon className="h-4 w-4 shrink-0" />
          <span>
            The DNS provider variables are baked into the Master container: this change takes effect only after the Master is redeployed.{' '}
            <Link to="/containers" className="underline text-amber-200">Open instances</Link>
          </span>
        </div>
      )}

      <div className="flex items-center justify-between gap-4">
        <span className="text-xs text-content-muted">
          {selected ? <>Current: <span className="text-content-primary">{selected.name}</span> · {selected.endpoint}</> : 'No emission credential selected'}
        </span>
        <button onClick={() => save.mutate()} disabled={!changed || save.isPending || !credentialId}
          className="px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:bg-surface-tertiary disabled:text-content-muted text-content-primary rounded-lg transition-colors">
          {save.isPending ? 'Saving...' : 'Save Emission Settings'}
        </button>
      </div>
    </div>
  );
}
