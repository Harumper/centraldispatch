// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useMemo, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronDownIcon, MagnifyingGlassIcon, PlusIcon, BoltIcon } from '@heroicons/react/24/outline';
import type { AxiosResponse } from 'axios';
import { backendApi } from '../services/api';
import type { Backend } from '../types/models';

/**
 * Single "freeSolo" combobox for choosing a backend (replaces the old
 * mode-toggle + "temporary" checkbox). Follows the creatable-combobox pattern:
 * type a name to pick a managed backend, or type an IP / host to use a one-off
 * endpoint (iDRAC, IPMI, Proxmox…). A typed address is a one-off by default —
 * created inline, hidden from the backends list, auto-cleaned when unused — with
 * an explicit "…and save it" option to promote it to a reusable backend. The
 * word "ephemeral/temporary" never appears; the behaviour is stated in plain
 * words on the option itself.
 *
 * Exactly one of `backendId` or `host` is set at a time (contract unchanged).
 */
export interface BackendInputValue {
  backendId: string | null;
  host: string;
  ephemeral?: boolean;
}

interface BackendInputProps {
  value: BackendInputValue;
  onChange: (value: BackendInputValue) => void;
  disabled?: boolean;
}

const SS_PENDING_BACKEND = 'pendingBackendId';

export default function BackendInput({ value, onChange, disabled }: BackendInputProps) {
  const { t } = useTranslation('backends');
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);

  const { data: backends } = useQuery<Backend[]>({
    queryKey: ['backends'],
    queryFn: () => backendApi.list().then((r: AxiosResponse) => r.data),
  });

  // A referenced backend may be ephemeral (hidden from the list) — fetch it on
  // its own so the closed field still shows the real host.
  const inList = !value.backendId || !!backends?.some((b) => b.id === value.backendId);
  const { data: fallbackSelected } = useQuery<Backend>({
    queryKey: ['backend', value.backendId],
    queryFn: () => backendApi.get(value.backendId as string).then((r: AxiosResponse) => r.data),
    enabled: !!value.backendId && !!backends && !inList,
  });
  const selected = backends?.find((b) => b.id === value.backendId) || fallbackSelected;

  // Claim a backend just created via /backends/new.
  useEffect(() => {
    if (value.backendId || value.host) return;
    const pending = sessionStorage.getItem(SS_PENDING_BACKEND);
    if (pending) {
      sessionStorage.removeItem(SS_PENDING_BACKEND);
      onChange({ backendId: pending, host: '', ephemeral: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    if (open) document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [open]);

  const q = query.trim();
  const filtered = useMemo(() => {
    if (!backends) return [];
    if (!q) return backends;
    const s = q.toLowerCase();
    return backends.filter((b) => b.name.toLowerCase().includes(s) || b.host.toLowerCase().includes(s));
  }, [backends, q]);

  // Offer the one-off / save options only when the typed text isn't already a
  // known backend host (in which case the user should just pick it).
  const canCreate = q.length > 0 && !backends?.some((b) => b.host === q);

  const pickManaged = (b: Backend) => {
    onChange({ backendId: b.id, host: '', ephemeral: false });
    setOpen(false); setQuery('');
  };
  const chooseHost = (host: string, save: boolean) => {
    onChange({ backendId: null, host, ephemeral: !save });
    setOpen(false); setQuery('');
  };
  const openFullForm = () => {
    const returnTo = location.pathname + location.search;
    navigate(`/backends/new?returnTo=${encodeURIComponent(returnTo)}`);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { setOpen(false); setQuery(''); }
    if (e.key === 'Enter' && q) {
      e.preventDefault();
      if (filtered.length === 1) pickManaged(filtered[0]);
      else if (canCreate) chooseHost(q, false); // Enter = one-off (fastest path)
    }
  };

  return (
    <div ref={wrapperRef} className="relative">
      {/* Closed field — shows the current value */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => { setOpen((o) => !o); setQuery(''); }}
        className="w-full flex items-center justify-between px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500 disabled:opacity-50"
      >
        {selected ? (
          <span className="flex items-center gap-2 min-w-0">
            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${selected.reachable ? 'bg-green-400' : 'bg-red-400'}`} />
            <span className="truncate">{selected.name}</span>
            <span className="text-xs text-content-secondary font-mono truncate">({selected.host})</span>
          </span>
        ) : value.host ? (
          <span className="flex items-center gap-2 min-w-0">
            <BoltIcon className="h-4 w-4 flex-shrink-0 text-amber-400" />
            <span className="font-mono truncate">{value.host}</span>
            <span className="flex-shrink-0 text-xs px-1.5 py-0.5 rounded badge-warning">
              {t('input.oneOffBadge', 'usage unique')}
            </span>
          </span>
        ) : (
          <span className="text-content-secondary">{t('input.placeholder', 'Choisir un backend ou saisir une adresse…')}</span>
        )}
        <ChevronDownIcon className="h-4 w-4 text-content-secondary flex-shrink-0" />
      </button>

      {/* Open — search + suggestions + create rows */}
      {open && (
        <div className="absolute z-30 mt-1 w-full bg-surface-secondary border border-border rounded-lg shadow-xl max-h-96 overflow-hidden flex flex-col">
          <div className="p-2 border-b border-border">
            <div className="relative">
              <MagnifyingGlassIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-content-muted" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder={t('input.searchPlaceholder', 'Nom d’un backend, ou IP / hôte (ex. 10.0.20.5)')}
                className="w-full pl-8 pr-2 py-1.5 bg-surface-primary border border-border rounded text-content-primary text-sm focus:outline-none focus:border-primary-500"
                // eslint-disable-next-line jsx-a11y/no-autofocus -- popover opened by user action, focus is expected
                autoFocus
              />
            </div>
          </div>

          <div className="overflow-y-auto flex-1">
            {/* Managed backends */}
            {filtered.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => pickManaged(b)}
                className={`w-full flex items-center gap-3 px-3 py-2 hover:bg-surface-tertiary text-left ${b.id === value.backendId ? 'bg-primary-500/10' : ''}`}
              >
                <span className={`w-2 h-2 rounded-full flex-shrink-0 ${b.reachable ? 'bg-green-400' : 'bg-red-400'}`} />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm text-content-primary truncate">{b.name}</span>
                  <span className="block text-xs text-content-secondary font-mono truncate">{b.host}</span>
                </span>
                {(b._count?.services || 0) > 0 && (
                  <span className="text-xs px-1.5 py-0.5 rounded bg-surface-tertiary text-neutral">{b._count?.services}</span>
                )}
              </button>
            ))}

            {filtered.length === 0 && !canCreate && (
              <p className="px-3 py-4 text-sm text-content-secondary text-center">{t('input.noBackends', 'Aucun backend enregistré')}</p>
            )}

            {/* One-off / save-as-reusable for a typed address */}
            {canCreate && (
              <div className="border-t border-border">
                <button
                  type="button"
                  onClick={() => chooseHost(q, false)}
                  className="w-full flex items-start gap-2.5 px-3 py-2.5 hover:bg-surface-tertiary text-left"
                >
                  <BoltIcon className="h-4 w-4 mt-0.5 flex-shrink-0 text-amber-400" />
                  <span className="min-w-0">
                    <span className="block text-sm text-content-primary">{t('input.chooseHost', 'Utiliser « {{host}} »', { host: q })}</span>
                    <span className="block text-xs text-content-secondary">{t('input.chooseHostHint', 'usage unique · non ajouté à votre liste')}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => chooseHost(q, true)}
                  className="w-full flex items-start gap-2.5 px-3 py-2.5 hover:bg-surface-tertiary text-left"
                >
                  <PlusIcon className="h-4 w-4 mt-0.5 flex-shrink-0 text-link" />
                  <span className="min-w-0">
                    <span className="block text-sm text-content-primary">{t('input.saveReusable', '…et l’enregistrer comme backend réutilisable')}</span>
                    <span className="block text-xs text-content-secondary">{t('input.saveReusableHint', 'ajouté à votre liste de backends')}</span>
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Full backend form (name, tags, health…) */}
          <button
            type="button"
            onClick={openFullForm}
            className="flex items-center justify-center gap-2 px-3 py-2.5 border-t border-border bg-primary-500/10 hover:bg-primary-500/20 text-sm font-medium text-link-hover hover:text-primary-200 transition-colors"
          >
            <PlusIcon className="h-4 w-4" />
            {t('input.createFull', 'Créer un backend (formulaire complet)')}
          </button>
        </div>
      )}
    </div>
  );
}
