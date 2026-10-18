// SPDX-License-Identifier: AGPL-3.0-or-later
import type { UseMutationResult } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore';
import { Panel } from 'reactflow';
import { ArrowPathIcon, CheckCircleIcon, ExclamationTriangleIcon, GlobeAltIcon, InformationCircleIcon, KeyIcon, LockClosedIcon } from '@heroicons/react/24/outline';
import type { Domain } from '../../types/models';
import { tlsTransitPath } from '../../lib/tlsLinks';

interface PendingChangesData {
  count: number;
}

interface ApplyAllResponse {
  data: {
    results: Array<{ success: boolean }>;
  };
}

interface CanvasToolbarProps {
  selectedDomain: string;
  setSelectedDomain: (domain: string) => void;
  domains: Domain[];
  showInternet: boolean;
  setShowInternet: (show: boolean | ((prev: boolean) => boolean)) => void;
  pendingChanges: PendingChangesData | undefined;
  applyAllChanges: UseMutationResult<ApplyAllResponse, Error, void>;
  onRefresh: () => void;
  legendOpen: boolean;
  onToggleLegend: () => void;
  /** UI-3a: the certificate layer (key location, termination, handover, failing renewal). */
  certLayerOn: boolean;
  onToggleCertLayer: () => void;
}

export default function CanvasToolbar({
  selectedDomain,
  setSelectedDomain,
  domains,
  showInternet,
  setShowInternet,
  pendingChanges,
  applyAllChanges,
  onRefresh,
  legendOpen,
  onToggleLegend,
  certLayerOn,
  onToggleCertLayer,
}: CanvasToolbarProps) {
  const { t } = useTranslation(['canvas']);
  const isClient = useAuthStore((s) => s.user?.role === 'CLIENT');

  return (
    <>
      {/* Top Left - Domain Selector */}
      <Panel position="top-left" className="flex gap-2">
        <div className="bg-surface-secondary rounded-lg border border-border p-2">
          <select
            value={selectedDomain}
            onChange={(e) => setSelectedDomain(e.target.value)}
            className="bg-surface-secondary border-border rounded-lg text-content-primary px-2 py-1 focus:outline-none focus:border-primary-500"
          >
            <option value="global">{t('canvas:allDomains')}</option>
            {domains.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>
        {/* T3: the domain view opens its TLS transit (the domain's Certificate tab) — not for a client (no domain page) */}
        {selectedDomain !== 'global' && !isClient && (
          <Link to={tlsTransitPath(selectedDomain)} data-testid="canvas-transit-link"
            className="flex items-center gap-1 px-3 py-2 rounded-lg border border-border bg-surface-secondary text-xs text-content-secondary hover:bg-surface-tertiary hover:text-content-primary transition-colors">
            <LockClosedIcon className="h-4 w-4" />{t('canvas:viewTransit')}
          </Link>
        )}
      </Panel>

      {/* Top Right - Controls */}
      <Panel position="top-right" className="flex gap-2">
        {/* Show/Hide Internet Toggle */}
        <button
          onClick={() => setShowInternet((prev: boolean) => !prev)}
          className={`flex items-center px-3 py-2 rounded-lg border transition-colors ${
            showInternet
              ? 'bg-emerald-600/20 border-emerald-600/50 text-emerald-400'
              : 'bg-surface-secondary border-border text-content-secondary hover:text-content-primary'
          }`}
          title={t('canvas:internetToggle')}
        >
          <GlobeAltIcon className="h-4 w-4 mr-1" />
          {t('canvas:internet')}
        </button>

        {/* Pending Changes Indicator */}
        {pendingChanges?.count != null && pendingChanges.count > 0 && (
          <button
            onClick={() => applyAllChanges.mutate()}
            disabled={applyAllChanges.isPending}
            className="flex items-center gap-2 px-4 py-2 bg-amber-600 rounded-lg hover:bg-amber-700 transition-colors text-white disabled:opacity-50"
            title={`${pendingChanges.count} instance(s) with pending changes`}
          >
            <ExclamationTriangleIcon className="h-5 w-5" />
            <span className="font-medium">
              {applyAllChanges.isPending ? t('canvas:applying') : `${t('canvas:applyChanges')} (${pendingChanges.count})`}
            </span>
          </button>
        )}
        {pendingChanges?.count === 0 && (
          <div className="flex items-center gap-2 px-4 py-2 bg-green-600/20 rounded-lg border border-green-600/50 text-green-400">
            <CheckCircleIcon className="h-5 w-5" />
            <span className="text-sm">{t('canvas:configSynced')}</span>
          </div>
        )}
        <button
          onClick={onRefresh}
          aria-label={t('canvas:refresh')}
          className="p-2 bg-surface-secondary rounded-lg border border-border hover:bg-surface-tertiary transition-colors"
        >
          <ArrowPathIcon className="h-5 w-5 text-content-secondary" />
        </button>
        <button
          type="button"
          onClick={onToggleCertLayer}
          aria-pressed={certLayerOn}
          title={t('canvas:certLayer.toggleTitle')}
          data-testid="cert-layer-toggle"
          className={`flex items-center gap-1 px-3 py-2 rounded-lg border transition-colors text-xs ${certLayerOn ? 'bg-primary-500/20 border-primary-500/40 text-link-hover' : 'bg-surface-secondary border-border text-content-secondary hover:bg-surface-tertiary'}`}
        >
          <KeyIcon className="h-4 w-4" />
          {t('canvas:certLayer.toggle')}
        </button>
        <button
          type="button"
          onClick={onToggleLegend}
          aria-pressed={legendOpen}
          aria-label={legendOpen ? t('canvas:legendClose') : t('canvas:legendOpen')}
          title={legendOpen ? t('canvas:legendClose') : t('canvas:legendOpen')}
          className={`flex items-center gap-1 px-3 py-2 rounded-lg border transition-colors text-xs ${legendOpen ? 'bg-primary-500/20 border-primary-500/40 text-link-hover' : 'bg-surface-secondary border-border text-content-secondary hover:bg-surface-tertiary'}`}
        >
          <InformationCircleIcon className="h-4 w-4" />
          {t('canvas:legend')}
        </button>
      </Panel>
    </>
  );
}
