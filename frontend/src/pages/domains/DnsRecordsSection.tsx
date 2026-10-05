// SPDX-License-Identifier: AGPL-3.0-or-later
/** Records of a local Technitium zone: list, add, delete, remove zone (extracted from DnsTab for S5). */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { dnsApi } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import { PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';

export interface DnsRecord {
  name: string;
  type: string;
  ttl: number;
  rData?: { value?: string; ipAddress?: string; cname?: string; text?: string };
}

const RECORD_TYPES = ['A', 'AAAA', 'CNAME', 'TXT', 'MX'];
const inputClass = 'px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm';

function recordValue(r: DnsRecord): string {
  return r.rData?.ipAddress || r.rData?.cname || r.rData?.text || r.rData?.value || '-';
}

interface Props { zone: string; onRemoveZone: () => void }

export default function DnsRecordsSection({ zone, onRemoveZone }: Props) {
  const { t } = useTranslation(['domains', 'common']);
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [showAdd, setShowAdd] = useState(false);
  const [draft, setDraft] = useState({ subdomain: '*', type: 'A', value: '', ttl: 300 });

  const { data: records, isLoading } = useQuery<DnsRecord[]>({
    queryKey: ['dns-records', zone],
    queryFn: () => dnsApi.listAllRecords(zone).then((r: AxiosResponse) => r.data),
  });

  const addMut = useMutation({
    mutationFn: () => dnsApi.addRecord(zone, draft),
    onSuccess: () => {
      toast.success(t('domains:dnsRecords.added'));
      setShowAdd(false);
      setDraft({ subdomain: '*', type: 'A', value: '', ttl: 300 });
      qc.invalidateQueries({ queryKey: ['dns-records', zone] });
    },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('domains:dnsRecords.addFailed')),
  });

  const deleteMut = useMutation({
    mutationFn: (r: DnsRecord) => {
      const subdomain = r.name === zone ? '@' : r.name.replace(`.${zone}`, '');
      return dnsApi.deleteRecord(zone, { subdomain, type: r.type, value: recordValue(r) });
    },
    onSuccess: () => {
      toast.success(t('domains:dnsRecords.deleted'));
      qc.invalidateQueries({ queryKey: ['dns-records', zone] });
    },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('domains:dnsRecords.deleteFailed')),
  });

  const handleDelete = async (r: DnsRecord) => {
    if (await confirm({ title: t('domains:dnsRecords.confirmTitle'), message: t('domains:dnsRecords.confirmMessage', { type: r.type, name: r.name, value: recordValue(r) }), confirmLabel: t('common:delete'), variant: 'danger' })) deleteMut.mutate(r);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('domains:dnsRecords.records')}</h3>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowAdd(true)} className="flex items-center gap-2 px-3 py-1.5 text-sm bg-primary-600 hover:bg-primary-500 text-white rounded-lg">
            <PlusIcon className="h-4 w-4" />{t('domains:dnsRecords.addRecord')}
          </button>
          <button onClick={onRemoveZone} className="flex items-center gap-2 px-3 py-1.5 text-sm text-red-400 hover:bg-red-500/20 rounded-lg">
            <TrashIcon className="h-4 w-4" />{t('domains:dnsRecords.removeZone')}
          </button>
        </div>
      </div>

      {showAdd && (
        <div className="mb-3 p-4 bg-surface-tertiary/50 border border-border-secondary rounded-lg space-y-3">
          <div className="grid grid-cols-[1fr_100px_2fr_80px] gap-2">
            <input type="text" value={draft.subdomain} onChange={(e) => setDraft({ ...draft, subdomain: e.target.value })} placeholder={t('domains:dnsRecords.subdomainPlaceholder')} className={inputClass} />
            <select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value })} className={inputClass}>
              {RECORD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <input type="text" value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })} placeholder={draft.type === 'A' ? '10.0.20.5' : t('domains:dnsRecords.valuePlaceholder')} className={inputClass} />
            <input type="number" value={draft.ttl} onChange={(e) => setDraft({ ...draft, ttl: parseInt(e.target.value) || 300 })} placeholder="TTL" className={inputClass} />
          </div>
          <div className="flex justify-end gap-2">
            <button onClick={() => setShowAdd(false)} className="px-3 py-1.5 text-sm text-content-secondary hover:text-content-primary">{t('common:cancel')}</button>
            <button onClick={() => addMut.mutate()} disabled={addMut.isPending || !draft.value.trim()}
              className="px-4 py-1.5 text-sm bg-primary-600 hover:bg-primary-500 text-white rounded-lg disabled:opacity-50">
              {addMut.isPending ? t('domains:dnsRecords.adding') : t('domains:dnsRecords.add')}
            </button>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="text-content-muted py-8 text-center">{t('common:loading')}</div>
      ) : !records || records.length === 0 ? (
        <div className="text-content-muted py-8 text-center bg-surface-tertiary/30 rounded-lg">{t('domains:dnsRecords.empty')}</div>
      ) : (
        <div className="bg-surface-tertiary/30 border border-border-secondary rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-surface-tertiary/60 text-content-secondary text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-2">{t('domains:dnsRecords.name')}</th>
                <th className="text-left px-4 py-2 w-20">{t('domains:dnsRecords.typeCol')}</th>
                <th className="text-left px-4 py-2">{t('domains:dnsRecords.value')}</th>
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
                    <button onClick={() => handleDelete(r)} className="p-1.5 text-red-400 hover:bg-red-500/20 rounded" title={t('domains:dnsRecords.deleteRecord')}>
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
  );
}
