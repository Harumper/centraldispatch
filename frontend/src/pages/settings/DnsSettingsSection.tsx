// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { settingsApi } from '../../services/api';
import { GlobeAltIcon, PlusIcon, XMarkIcon } from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import type { AppSettings } from '../../types/models';

const inputClass = 'w-full bg-surface-tertiary border border-border-secondary rounded-lg px-3 py-2 text-content-primary text-sm focus:outline-none focus:ring-2 focus:ring-primary-500';

interface ListEditorProps {
  label: string;
  hint: string;
  values: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
}

function ListEditor({ label, hint, values, onChange, placeholder }: ListEditorProps) {
  const [draft, setDraft] = useState('');
  return (
    <div>
      <label className="block text-sm text-content-secondary mb-1">{label}</label>
      <p className="text-xs text-content-muted mb-2">{hint}</p>
      <div className="space-y-2">
        {values.map((v, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="flex-1 px-3 py-2 bg-surface-tertiary/60 border border-border-secondary rounded-lg text-content-primary font-mono text-sm">{v}</span>
            <button
              type="button"
              onClick={() => onChange(values.filter((_, j) => j !== i))}
              className="p-2 text-red-400 hover:bg-red-500/20 rounded-lg"
              aria-label={`Remove ${v}`}
            >
              <XMarkIcon className="h-4 w-4" />
            </button>
          </div>
        ))}
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={placeholder}
            className={inputClass}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && draft.trim()) {
                e.preventDefault();
                if (!values.includes(draft.trim())) onChange([...values, draft.trim()]);
                setDraft('');
              }
            }}
          />
          <button
            type="button"
            onClick={() => {
              const v = draft.trim();
              if (!v) return;
              if (!values.includes(v)) onChange([...values, v]);
              setDraft('');
            }}
            className="p-2 bg-primary-600 hover:bg-primary-500 text-white rounded-lg"
            aria-label="Add"
          >
            <PlusIcon className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function DnsSettingsSection() {
  const qc = useQueryClient();
  const [forwarders, setForwarders] = useState<string[]>([]);
  const [suffixes, setSuffixes] = useState<string[]>([]);
  const [targetIp, setTargetIp] = useState('');
  const [lanRanges, setLanRanges] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);

  const { data: settings } = useQuery<AppSettings>({
    queryKey: ['app-settings'],
    queryFn: () => settingsApi.getSettings().then((r: AxiosResponse) => r.data),
  });

  useEffect(() => {
    if (!settings || dirty) return;
    setForwarders(settings.dnsForwarders || []);
    setSuffixes(settings.dnsLocalSuffixes || []);
    setTargetIp(settings.localDnsTargetIp || '');
    setLanRanges(settings.lanRanges || []);
  }, [settings, dirty]);

  const saveMut = useMutation({
    mutationFn: (data: Partial<AppSettings>) => settingsApi.updateSettings(data as Record<string, unknown>),
    onSuccess: () => {
      toast.success('DNS settings saved');
      qc.invalidateQueries({ queryKey: ['app-settings'] });
      setDirty(false);
    },
    onError: (e: AxiosError<{ error?: string }>) =>
      toast.error(e.response?.data?.error || 'Failed to save'),
  });

  const handleSave = () => {
    saveMut.mutate({
      dnsForwarders: forwarders,
      dnsLocalSuffixes: suffixes,
      localDnsTargetIp: targetIp.trim() || null,
      lanRanges,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <GlobeAltIcon className="h-6 w-6 text-primary-400" />
        <div>
          <h2 className="text-lg font-semibold text-content-primary">Internal DNS</h2>
          <p className="text-sm text-content-secondary">Configure the embedded Technitium DNS server.</p>
        </div>
      </div>

      <div className="space-y-6 p-6 bg-surface-tertiary/30 border border-border rounded-xl">
        <ListEditor
          label="Upstream forwarders"
          hint="DNS servers Technitium queries for non-local domains. Pushed live to Technitium when you save."
          values={forwarders}
          onChange={(v) => { setForwarders(v); setDirty(true); }}
          placeholder="e.g. 1.1.1.1 or your-pfsense.lan"
        />

        <ListEditor
          label="Local domain suffixes"
          hint="Domains ending in any of these are treated as local (auto-LOCAL provider on creation)."
          values={suffixes}
          onChange={(v) => { setSuffixes(v); setDirty(true); }}
          placeholder="e.g. .lan or .home"
        />

        <div>
          <label className="block text-sm text-content-secondary mb-1" htmlFor="local-dns-target-ip">Local wildcard target IP (Traefik LAN IP)</label>
          <p className="text-xs text-content-muted mb-2">
            Where the <span className="font-mono">@</span> and <span className="font-mono">*</span> records of a locally resolved domain point: the LAN IP of the Traefik entry point.
            Empty = legacy fallback to the DNS server IP (only right when Technitium and Traefik share the host).{settings?.metricsScrapeHost ? <> Suggested: <span className="font-mono">{settings.metricsScrapeHost}</span> (the Docker host LAN IP).</> : null}
          </p>
          <input id="local-dns-target-ip" type="text" value={targetIp} placeholder="e.g. 10.0.60.10"
            onChange={(e) => { setTargetIp(e.target.value); setDirty(true); }}
            className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:outline-none focus:border-primary-500" />
        </div>

        <ListEditor
          label="LAN ranges (automatic lan-only allow list)"
          hint="Domains resolved by the internal DNS get an ipAllowList on their routers: only these source ranges may reach them (403 otherwise). Defaults to RFC1918 + the Netbird peer range; must not be empty."
          values={lanRanges}
          onChange={(v) => { setLanRanges(v); setDirty(true); }}
          placeholder="e.g. 10.0.60.0/24 or 100.64.0.0/10"
        />

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              if (!settings) return;
              setForwarders(settings.dnsForwarders || []);
              setSuffixes(settings.dnsLocalSuffixes || []);
              setTargetIp(settings.localDnsTargetIp || '');
              setLanRanges(settings.lanRanges || []);
              setDirty(false);
            }}
            disabled={!dirty}
            className="px-4 py-2 text-sm text-content-secondary hover:text-content-primary disabled:opacity-50"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!dirty || saveMut.isPending}
            className="px-4 py-2 text-sm bg-primary-600 hover:bg-primary-500 text-white rounded-lg disabled:opacity-50"
          >
            {saveMut.isPending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
