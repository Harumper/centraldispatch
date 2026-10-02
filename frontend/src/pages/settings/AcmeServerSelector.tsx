// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * ACME directory (Production / Staging / custom CA). Staging = Let's Encrypt's test CA:
 * certificates are NOT trusted by browsers and, because the DNS-01 resolver shares the
 * setting, every production certificate is re-issued against staging while it is active.
 * Changing the server changes traefik.yml (caServer) → the B4 banner asks to recreate the Master.
 */
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ExclamationTriangleIcon, BeakerIcon } from '@heroicons/react/24/outline';
import { settingsApi } from '../../services/api';
import { getApiErrorMessage } from '../../lib/apiError';
import { ACME_PRODUCTION, ACME_STAGING, acmeServerPreset, isStagingServer, type AcmeServerPreset } from '../../lib/acmeServer';

const inputClass = 'w-full bg-surface-tertiary border border-border-secondary rounded-lg px-4 py-2 text-content-primary focus:ring-2 focus:ring-primary-500';

export function StagingBadge({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <div role="status" data-testid="staging-badge" className="mb-4 p-3 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-200 text-sm flex items-center gap-2">
      <BeakerIcon className="h-5 w-5 text-amber-400" />
      <span><strong>Staging mode active</strong> — certificates come from the Let&apos;s Encrypt test CA and are not trusted by browsers. Switch back to Production after your tests.</span>
    </div>
  );
}

export default function AcmeServerSelector({ current }: { current: string | null | undefined }) {
  const queryClient = useQueryClient();
  const saved = current || ACME_PRODUCTION;
  const [preset, setPreset] = useState<AcmeServerPreset>(acmeServerPreset(saved));
  const [custom, setCustom] = useState(acmeServerPreset(saved) === 'custom' ? saved : '');
  useEffect(() => { setPreset(acmeServerPreset(saved)); setCustom(acmeServerPreset(saved) === 'custom' ? saved : ''); }, [saved]);

  const value = preset === 'production' ? ACME_PRODUCTION : preset === 'staging' ? ACME_STAGING : custom.trim();
  const changed = value !== saved;
  const save = useMutation({
    mutationFn: () => settingsApi.updateSettings({ acmeServer: value }),
    onSuccess: () => {
      toast.success('ACME server saved — recreate the Master to apply (static config change)');
      queryClient.invalidateQueries({ queryKey: ['app-settings'] });
      queryClient.invalidateQueries({ queryKey: ['acme-status'] });
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, 'Failed to save the ACME server')),
  });

  return (
    <div className="pt-4 border-t border-border space-y-3">
      <label htmlFor="acme-server" className="block text-sm text-content-secondary">ACME server</label>
      <div className="flex gap-3">
        <select id="acme-server" value={preset} onChange={(e) => setPreset(e.target.value as AcmeServerPreset)} className={inputClass}>
          <option value="production">Production — Let&apos;s Encrypt (trusted certificates)</option>
          <option value="staging">Staging — Let&apos;s Encrypt test CA (for testing only)</option>
          <option value="custom">Custom ACME directory…</option>
        </select>
        <button onClick={() => save.mutate()} disabled={!changed || save.isPending || (preset === 'custom' && !/^https?:\/\//.test(custom.trim()))}
          className="px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:bg-surface-tertiary disabled:text-content-muted text-content-primary rounded-lg transition-colors whitespace-nowrap">
          {save.isPending ? 'Saving...' : 'Save ACME server'}
        </button>
      </div>
      {preset === 'custom' && (
        <input type="url" aria-label="Custom ACME directory URL" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="https://ca.example.com/acme/directory" className={inputClass} />
      )}
      <p className="text-xs text-content-muted font-mono truncate" title={saved}>Current: {saved}</p>
      {isStagingServer(value) && (
        <div role="alert" className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/40 text-amber-200 text-xs flex items-start gap-2">
          <ExclamationTriangleIcon className="h-4 w-4 flex-shrink-0 text-amber-400" />
          <span>Certificates will be issued by the Let&apos;s Encrypt <strong>test CA</strong>, NOT recognised by browsers. Use it for testing only. Your production certificates will be re-issued against staging as long as this setting is active. Switch back to Production after your tests, then recreate the Master.</span>
        </div>
      )}
    </div>
  );
}
