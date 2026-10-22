// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Settings → VPN (opt-in module, lazy-loaded). The CentralDispatch VPN lets the Traefik
 * instances reach machines OUTSIDE the local network. This section sets the VPN range and
 * the public NAME (the ports are infra, in the .env, shown read-only); the first save generates the authority (CA) and the CD node.
 * Settings socle: SettingsSections, the label / control grid, tokens. Its own action row stays (the first save is an
 * « Activate », possible without an edit) — same routes, same payloads.
 */
import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { ExclamationTriangleIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { INPUT_CLASS_FORM, BTN_PRIMARY, BTN_SECONDARY } from '../../lib/ui';
import SettingsSection, { SettingsStack } from '../../components/settings/SettingsSection';
import FormGrid, { FormRow } from '../../components/settings/FormGrid';
import { vpnApi, type VpnPreflight, type EndpointCheck } from './vpnApi';
import EndpointCheckResult from './EndpointCheckResult';
import VpnStatusCard from './VpnStatusCard';
import VpnServiceControls from './VpnServiceControls';

type ApiError = { response?: { data?: { error?: string; preflight?: VpnPreflight } } };

function PreflightResult({ result }: { result: VpnPreflight }) {
  const { t } = useTranslation('vpn');
  if (result.valid) {
    return <p className="text-xs text-success" data-testid="vpn-preflight-ok">{t(result.hostRoutesChecked ? 'preflight.ok' : 'preflight.okDockerOnly')}</p>;
  }
  return (
    <div role="alert" className="text-xs text-warning bg-warning-bg border border-warning-border rounded-lg p-3 space-y-1" data-testid="vpn-preflight-ko">
      {result.problem && <p>{t(`preflight.problem.${result.problem}`)}</p>}
      {result.conflicts.map((c) => (
        <p key={`${c.source}-${c.cidr}`}>{t(`preflight.conflict.${c.source}`, { name: c.name, cidr: c.cidr })}</p>
      ))}
    </div>
  );
}

export default function VpnSettingsSection() {
  const { t } = useTranslation(['vpn', 'common']);
  const queryClient = useQueryClient();
  const { data: view, isLoading, isError } = useQuery({ queryKey: ['vpn'], queryFn: vpnApi.get });
  const [cidr, setCidr] = useState('');
  const [endpoint, setEndpoint] = useState('');
  const [preflight, setPreflight] = useState<VpnPreflight | null>(null);
  const [endpointCheck, setEndpointCheck] = useState<EndpointCheck | null>(null);

  useEffect(() => {
    if (view) { setCidr(view.cidr); setEndpoint(view.publicHost ?? ''); }
  }, [view]);

  const check = useMutation({ mutationFn: () => vpnApi.preflight(cidr.trim()), onSuccess: setPreflight });
  const checkEp = useMutation({ mutationFn: (ep: string) => vpnApi.checkEndpoint(ep), onSuccess: setEndpointCheck, onError: () => toast.error(t('common:errors.generic')) });
  const applyEndpoint = (ep: string) => { setEndpoint(ep); setEndpointCheck(null); checkEp.mutate(ep); };
  const save = useMutation({
    mutationFn: () => vpnApi.save({ cidr: cidr.trim(), publicHost: endpoint.trim() || null }),
    onSuccess: (next) => {
      toast.success(t(view?.initialized ? 'vpn:toasts.saved' : 'vpn:toasts.activated'));
      setPreflight(null);
      queryClient.setQueryData(['vpn'], next);
    },
    onError: (err: ApiError) => {
      if (err.response?.data?.preflight) setPreflight(err.response.data.preflight);
      toast.error(err.response?.data?.error || t('common:errors.saveFailed'));
    },
  });
  const reload = useMutation({
    mutationFn: vpnApi.reload,
    onSuccess: (next) => { toast.success(t('vpn:toasts.reloaded')); queryClient.setQueryData(['vpn'], next); },
    onError: () => toast.error(t('vpn:toasts.reloadFailed')),
  });

  // Settings socle: an unreadable configuration (rights, module) is SAID — never an endless « loading »
  if (isError) return <SettingsSection title={t('vpn:title')} testId="vpn-unavailable"><p className="text-sm text-content-muted">{t('vpn:unavailable')}</p></SettingsSection>;
  if (isLoading || !view) return <p className="text-sm text-content-muted">{t('common:loading')}</p>;

  return (
    <div data-testid="vpn-settings"><SettingsStack>
      <SettingsSection title={t('vpn:title')} help={t('vpn:intro')} testId="vpn-status-section">
        <VpnStatusCard view={view} />
      </SettingsSection>

      <SettingsSection title={t('vpn:form.title')} testId="vpn-form-section">
      <FormGrid>
        <FormRow id="vpn-cidr" label={t('vpn:form.range')}>
          <div className="flex flex-wrap gap-2">
            <input id="vpn-cidr" className={`${INPUT_CLASS_FORM} font-mono flex-1 min-w-[10rem] disabled:opacity-60`} value={cidr} placeholder="10.88.0.0/16" disabled={view.rangeLocked}
              onChange={(e) => { setCidr(e.target.value); setPreflight(null); }} />
            <button type="button" className={BTN_SECONDARY} onClick={() => check.mutate()} disabled={view.rangeLocked || check.isPending || !cidr.trim()}>
              {t('vpn:form.check')}
            </button>
          </div>
          <p className="text-xs text-content-muted" data-testid={view.rangeLocked ? 'vpn-range-locked' : undefined}>
            {view.rangeLocked ? t('vpn:form.rangeLocked', { count: view.remoteBackendCount }) : t('vpn:form.rangeHint')}
          </p>
          {preflight && <PreflightResult result={preflight} />}
        </FormRow>

        <FormRow id="vpn-endpoint" label={t('vpn:form.endpoint')}>
          <div className="flex flex-wrap gap-2">
            <input id="vpn-endpoint" className={`${INPUT_CLASS_FORM} font-mono flex-1 min-w-[10rem]`} value={endpoint} placeholder={view.suggestedHost ?? 'vpn.example.com'}
              onChange={(e) => { setEndpoint(e.target.value); setEndpointCheck(null); }} />
            {/* The port is infra (.env), never typed: read-only, so it cannot drift from the real one. */}
            <span className="shrink-0 self-center font-mono text-sm text-content-secondary" data-testid="vpn-public-port" title={t('vpn:form.portSource')}>:{view.publicPort}</span>
            <button type="button" className={BTN_SECONDARY} disabled={!/^[A-Za-z0-9.-]+$/.test(endpoint.trim()) || checkEp.isPending}
              onClick={() => checkEp.mutate(endpoint.trim())}>{t('vpn:form.checkEndpoint')}</button>
          </div>
          <p className="text-xs text-content-muted">{t('vpn:form.endpointHint')}</p>
          <p className="text-xs text-content-muted" data-testid="vpn-port-info">
            {t(view.publicPort === view.listenPort ? 'vpn:form.portInfo' : 'vpn:form.portInfoRemap', { publicPort: view.publicPort, listenPort: view.listenPort })}
          </p>
          {endpointCheck && <EndpointCheckResult result={endpointCheck} />}
          {view.remoteBackendCount > 0 && endpoint.trim() !== (view.publicHost ?? '') && (
            <p className="text-xs text-warning" data-testid="vpn-endpoint-warning">{t('vpn:form.endpointChangeWarning', { count: view.remoteBackendCount })}</p>
          )}
          {view.suggestedHost && endpoint.trim() !== view.suggestedHost && (
            <div className="text-xs text-content-muted space-y-1" data-testid="vpn-endpoint-suggestion">
              <button type="button" className="text-link hover:underline" onClick={() => applyEndpoint(view.suggestedHost!)}>
                {t('vpn:form.useSuggested', { endpoint: view.suggestedHost })}
              </button>
              <p>{t(`vpn:form.suggestionSource.${view.suggestionSource ?? 'master'}`)} {t('vpn:form.suggestionCreate')}</p>
              {view.hostAlternatives.length > 0 && (
                <p>{t('vpn:form.otherZones')}{' '}
                  {view.hostAlternatives.map((a) => (
                    <button key={a} type="button" className="text-link hover:underline mr-2" onClick={() => applyEndpoint(a)}>{a}</button>
                  ))}
                </p>
              )}
            </div>
          )}
        </FormRow>
      </FormGrid>

        <div role="note" className="flex items-start gap-2 text-xs text-warning bg-warning-bg border border-warning-border rounded-lg p-3">
          <ExclamationTriangleIcon className="h-4 w-4 shrink-0" />
          <span>{t(view.publicPort === view.listenPort ? 'vpn:prerequisite' : 'vpn:prerequisiteRemap', { port: view.listenPort, publicPort: view.publicPort, listenPort: view.listenPort })}</span>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" className={BTN_PRIMARY} onClick={() => save.mutate()} disabled={save.isPending || !cidr.trim()}>
            {save.isPending ? t('common:saving') : t(view.initialized ? 'common:save' : 'vpn:form.activate')}
          </button>
          {view.initialized && (
            <button type="button" className={`${BTN_SECONDARY} inline-flex items-center gap-1.5`} onClick={() => reload.mutate()} disabled={reload.isPending}>
              <ArrowPathIcon className="h-4 w-4" /> {t('vpn:form.reload')}
            </button>
          )}
        </div>
        {!view.initialized && <p className="text-xs text-content-muted">{t('vpn:form.activateHint')}</p>}
      </SettingsSection>
      {view.initialized && <SettingsSection title={t('vpn:service.title')} testId="vpn-service-section"><VpnServiceControls view={view} /></SettingsSection>}
    </SettingsStack></div>
  );
}
