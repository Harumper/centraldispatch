import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { dnsApi, settingsApi } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import TxtBlockerPanel from './TxtBlockerPanel';
import {
  GlobeAltIcon, PlusIcon, TrashIcon, ArrowTopRightOnSquareIcon,
  CheckCircleIcon, ExclamationCircleIcon, BoltIcon,
} from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import type { Domain } from '../../types';

interface DnsRecord {
  name: string;
  type: string;
  ttl: number;
  rData?: { value?: string; ipAddress?: string; cname?: string; text?: string };
}

interface ZoneCheck {
  /** The name has a local suffix (.lan, .local…): mkcert, no public zone, no TXT blocker needed. */
  isLocalSuffix?: boolean;
  exists: boolean;
}

const RECORD_TYPES = ['A', 'AAAA', 'CNAME', 'TXT', 'MX'];

function recordValue(r: DnsRecord): string {
  return r.rData?.ipAddress || r.rData?.cname || r.rData?.text || r.rData?.value || '-';
}

interface DnsTabProps {
  domain: Domain;
}

export default function DnsTab({ domain }: DnsTabProps) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const zone = domain.name;
  const technitiumUrl = `http://${window.location.hostname}:23080`;

  const [showAdd, setShowAdd] = useState(false);
  const [draft, setDraft] = useState({ subdomain: '*', type: 'A', value: '', ttl: 300 });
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

  const { data: records, isLoading } = useQuery<DnsRecord[]>({
    queryKey: ['dns-records', zone],
    queryFn: () => dnsApi.listAllRecords(zone).then((r: AxiosResponse) => r.data),
    enabled: zoneExists,
  });

  const setupMut = useMutation({
    mutationFn: (serverIp?: string) => dnsApi.setupLocal(zone, serverIp),
    onSuccess: () => {
      toast.success('Local zone created with wildcard record');
      qc.invalidateQueries({ queryKey: ['dns-zone-check', zone] });
      qc.invalidateQueries({ queryKey: ['dns-records', zone] });
    },
    onError: (e: AxiosError<{ error?: string }>) =>
      toast.error(e.response?.data?.error || 'Failed to set up local DNS'),
  });

  const addMut = useMutation({
    mutationFn: () => dnsApi.addRecord(zone, draft),
    onSuccess: () => {
      toast.success('Record added');
      setShowAdd(false);
      setDraft({ subdomain: '*', type: 'A', value: '', ttl: 300 });
      qc.invalidateQueries({ queryKey: ['dns-records', zone] });
    },
    onError: (e: AxiosError<{ error?: string }>) =>
      toast.error(e.response?.data?.error || 'Failed to add record'),
  });

  const deleteMut = useMutation({
    mutationFn: (r: DnsRecord) => {
      const subdomain = r.name === zone ? '@' : r.name.replace(`.${zone}`, '');
      return dnsApi.deleteRecord(zone, { subdomain, type: r.type, value: recordValue(r) });
    },
    onSuccess: () => {
      toast.success('Record deleted');
      qc.invalidateQueries({ queryKey: ['dns-records', zone] });
    },
    onError: (e: AxiosError<{ error?: string }>) =>
      toast.error(e.response?.data?.error || 'Failed to delete record'),
  });

  const removeZoneMut = useMutation({
    mutationFn: () => dnsApi.removeLocal(zone),
    onSuccess: () => {
      toast.success('Local zone removed');
      qc.invalidateQueries({ queryKey: ['dns-zone-check', zone] });
      qc.invalidateQueries({ queryKey: ['dns-records', zone] });
    },
    onError: (e: AxiosError<{ error?: string }>) =>
      toast.error(e.response?.data?.error || 'Failed to remove zone'),
  });

  const handleDelete = async (r: DnsRecord) => {
    if (await confirm({
      title: 'Delete DNS record',
      message: `Delete ${r.type} ${r.name} → ${recordValue(r)}?`,
      confirmLabel: 'Delete',
      variant: 'danger',
    })) deleteMut.mutate(r);
  };

  const handleRemoveZone = async () => {
    if (await confirm({
      title: 'Remove local zone',
      message: `Delete the entire ${zone} zone from the internal DNS server? This stops local resolution for this domain.`,
      confirmLabel: 'Remove',
      variant: 'danger',
    })) removeZoneMut.mutate();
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
        <a
          href={technitiumUrl} target="_blank" rel="noreferrer"
          className="flex items-center gap-2 px-3 py-2 text-sm bg-surface-tertiary hover:bg-surface-tertiary/80 text-content-primary rounded-lg"
        >
          Technitium UI <ArrowTopRightOnSquareIcon className="h-4 w-4" />
        </a>
      </div>

      <div className={`p-4 rounded-lg border ${zoneExists ? 'bg-green-500/10 border-green-500/30' : 'bg-amber-500/10 border-amber-500/30'}`}>
        <div className="flex items-center gap-3">
          {zoneExists
            ? <CheckCircleIcon className="h-6 w-6 text-green-400 flex-shrink-0" />
            : <ExclamationCircleIcon className="h-6 w-6 text-amber-400 flex-shrink-0" />}
          <div className="flex-1">
            <div className="text-content-primary font-medium">
              {zoneExists ? 'Zone exists' : 'No local zone yet'}
            </div>
            <div className="text-sm text-content-secondary">
              {zoneExists
                ? 'This domain is resolved by the internal Technitium DNS.'
                : 'Create the zone with a wildcard record to start resolving this domain locally.'}
            </div>
          </div>
        </div>
        {!zoneExists && (
          <div className="mt-4 flex items-end gap-3">
            <div className="flex-1">
              <label className="block text-xs text-content-secondary mb-1 uppercase tracking-wide">Target IP</label>
              <input
                type="text"
                value={setupTargetIp}
                onChange={(e) => setSetupTargetIp(e.target.value)}
                placeholder="e.g. 10.0.20.10 (Traefik instance LAN IP)"
                className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:outline-none focus:border-primary-500"
              />
              <p className="text-xs text-content-muted mt-1">
                IP that the wildcard A record will resolve to (typically your Traefik instance). Leave empty to use the server default.
              </p>
            </div>
            <button
              onClick={() => setupMut.mutate(setupTargetIp.trim() || undefined)}
              disabled={setupMut.isPending}
              className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-500 text-white rounded-lg disabled:opacity-50 flex-shrink-0"
            >
              <BoltIcon className="h-4 w-4" />
              {setupMut.isPending ? 'Creating…' : 'Setup local resolution'}
            </button>
          </div>
        )}
      </div>

      {/* Split-DNS S1: a public sub-domain resolved locally needs the wildcard-cascade TXT blocker at the provider. */}
      {zoneExists && !check?.isLocalSuffix && <TxtBlockerPanel domainName={zone} />}

      {zoneExists && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">Records</h3>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowAdd(true)}
                className="flex items-center gap-2 px-3 py-1.5 text-sm bg-primary-600 hover:bg-primary-500 text-white rounded-lg"
              >
                <PlusIcon className="h-4 w-4" />Add record
              </button>
              <button
                onClick={handleRemoveZone}
                className="flex items-center gap-2 px-3 py-1.5 text-sm text-red-400 hover:bg-red-500/20 rounded-lg"
              >
                <TrashIcon className="h-4 w-4" />Remove zone
              </button>
            </div>
          </div>

          {showAdd && (
            <div className="mb-3 p-4 bg-surface-tertiary/50 border border-border-secondary rounded-lg space-y-3">
              <div className="grid grid-cols-[1fr_100px_2fr_80px] gap-2">
                <input
                  type="text" value={draft.subdomain}
                  onChange={(e) => setDraft({ ...draft, subdomain: e.target.value })}
                  placeholder="subdomain (* or @)"
                  className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm"
                />
                <select
                  value={draft.type}
                  onChange={(e) => setDraft({ ...draft, type: e.target.value })}
                  className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm"
                >
                  {RECORD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
                <input
                  type="text" value={draft.value}
                  onChange={(e) => setDraft({ ...draft, value: e.target.value })}
                  placeholder={draft.type === 'A' ? '10.0.20.5' : 'value'}
                  className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm"
                />
                <input
                  type="number" value={draft.ttl}
                  onChange={(e) => setDraft({ ...draft, ttl: parseInt(e.target.value) || 300 })}
                  placeholder="TTL"
                  className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button onClick={() => setShowAdd(false)}
                  className="px-3 py-1.5 text-sm text-content-secondary hover:text-content-primary">Cancel</button>
                <button onClick={() => addMut.mutate()}
                  disabled={addMut.isPending || !draft.value.trim()}
                  className="px-4 py-1.5 text-sm bg-primary-600 hover:bg-primary-500 text-white rounded-lg disabled:opacity-50">
                  {addMut.isPending ? 'Adding…' : 'Add'}
                </button>
              </div>
            </div>
          )}

          {isLoading ? (
            <div className="text-content-muted py-8 text-center">Loading…</div>
          ) : !records || records.length === 0 ? (
            <div className="text-content-muted py-8 text-center bg-surface-tertiary/30 rounded-lg">
              No records yet.
            </div>
          ) : (
            <div className="bg-surface-tertiary/30 border border-border-secondary rounded-lg overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-surface-tertiary/60 text-content-secondary text-xs uppercase">
                  <tr>
                    <th className="text-left px-4 py-2">Name</th>
                    <th className="text-left px-4 py-2 w-20">Type</th>
                    <th className="text-left px-4 py-2">Value</th>
                    <th className="text-right px-4 py-2 w-20">TTL</th>
                    <th className="w-12"></th>
                  </tr>
                </thead>
                <tbody>
                  {records.map((r, i) => (
                    <tr key={i} className="border-t border-border-secondary">
                      <td className="px-4 py-2 font-mono text-content-primary">{r.name || '@'}</td>
                      <td className="px-4 py-2"><span className="text-xs px-2 py-0.5 bg-primary-500/20 text-primary-300 rounded">{r.type}</span></td>
                      <td className="px-4 py-2 font-mono text-content-secondary">{recordValue(r)}</td>
                      <td className="px-4 py-2 text-right text-content-muted">{r.ttl}</td>
                      <td className="px-2 py-2">
                        <button onClick={() => handleDelete(r)}
                          className="p-1.5 text-red-400 hover:bg-red-500/20 rounded"
                          title="Delete record">
                          <TrashIcon className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
