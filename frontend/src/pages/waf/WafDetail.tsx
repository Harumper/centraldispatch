// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  ArrowTopRightOnSquareIcon, ShieldCheckIcon,
  AdjustmentsHorizontalIcon, ShieldExclamationIcon, DocumentTextIcon,
} from '@heroicons/react/24/outline';
import type { AxiosResponse } from 'axios';
import { traefikApi } from '../../services/api';
import { useWafStatus } from '../../hooks/useWafStatus';
import { useWafActions } from '../../hooks/useWafActions';
import { useConfirm } from '../../hooks/useConfirm';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import WafStatusBadge from '../containers/WafStatusBadge';
import WafActionButtons from '../containers/WafActionButtons';
import WafConfigGrid from '../containers/WafConfigGrid';
import WafEnableEmptyState from '../containers/WafEnableEmptyState';
import WafRoutingErrorBanner from '../../components/waf/WafRoutingErrorBanner';
import WafEventsLog from './WafEventsLog';
import WafDomainsList from './WafDomainsList';
import WafImageCard from './WafImageCard';
import DetailLayout from '../../components/DetailLayout';
import type { TraefikInstance } from '../../types';

// Brique 4-bis: the WAF is MANAGED HERE, per domain (Domains tab: on/off, mode, level, exclusions), next to the
// Dispatcher's WAF container (state, image, events). The domain view only consults and links back here.
type TabKey = 'config' | 'domains' | 'events';
const TABS: Array<{ key: TabKey; icon: typeof AdjustmentsHorizontalIcon }> = [
  { key: 'config', icon: AdjustmentsHorizontalIcon },
  { key: 'domains', icon: ShieldExclamationIcon },
  { key: 'events', icon: DocumentTextIcon },
];

/**
 * /waf/:instanceId — dedicated WAF page. W2: the page header owns the status
 * badge and the Deploy / Redeploy / Remove actions (one useWafActions), and the
 * content is tabbed: Configuration (network, backend, engine image), Domains (the
 * per-domain WAF, edited here), Events. Tab panels stay mounted
 * (hidden) so unsaved edits survive a tab switch; leaving the page with unsaved
 * exclusions asks first, and a browser unload warns.
 */
export default function WafDetail() {
  const { instanceId } = useParams<{ instanceId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { t } = useTranslation(['waf', 'common']);
  const [dirty, setDirty] = useState(false); // unsaved exclusions in a domain row
  const [searchParams] = useSearchParams();
  // `?tab=` deep-links from the canvas (Lot 3); `?domain=` (the domain view) opens the Domains tab on its row.
  const requestedTab = searchParams.get('domain') ? 'domains' : searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<TabKey>(TABS.some(t => t.key === requestedTab) ? requestedTab as TabKey : 'config');
  useUnsavedChanges(dirty);

  const { data: instance, isLoading } = useQuery<TraefikInstance>({
    queryKey: ['traefik-instance', instanceId],
    queryFn: () => traefikApi.getInstance(instanceId!).then((res: AxiosResponse) => res.data),
    enabled: !!instanceId,
  });
  const statusQuery = useWafStatus(instanceId ?? '', !!instance?.wafEnabled);
  const { deploy, undeploy, redeploy, routingError } = useWafActions(instanceId ?? '');

  const leaveTo = async (to: string) => {
    if (dirty && !(await confirm({
      title: t('waf:detail.unsavedTitle'),
      message: t('waf:detail.unsavedText'),
      confirmLabel: t('waf:detail.unsavedConfirm'),
      variant: 'warning',
    }))) return;
    navigate(to);
  };

  const onRefresh = () => {
    queryClient.invalidateQueries({ queryKey: ['traefik-instance', instanceId] });
    queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
  };

  const handleRemoveWaf = async () => {
    if (await confirm({ title: t('waf:overview.undeployConfirmTitle'), message: t('waf:overview.undeployConfirmText'), confirmLabel: t('waf:overview.actionUndeploy'), variant: 'warning' })) {
      undeploy.mutate();
    }
  };

  const back = { label: t('common:back'), onClick: () => leaveTo('/waf') };
  if (isLoading) return <DetailLayout back={back} icon={null} title="" loading />;
  if (!instance) return <DetailLayout back={back} icon={null} title="" notFound={{ label: t('common:errors.notFound') }} />;

  const isWafDeployed = !!instance.wafContainerName;
  const eligible = instance.role === 'DISPATCHER' && !!instance.parentId; // same guard as the server (setDomainWaf)

  return (
    <DetailLayout
      back={back}
      card={false}
      fill={instance.wafEnabled && isWafDeployed && activeTab === 'events'} // the events viewer fills the window
      icon={<div className="p-3 rounded-xl bg-warning-bg"><ShieldCheckIcon className="h-7 w-7 text-warning" /></div>}
      title={instance.name}
      badges={<>
        <span className="text-xs px-2 py-0.5 rounded badge-info">{instance.role}</span>
        {instance.wafEnabled && (
          <WafStatusBadge isLoading={statusQuery.isLoading} isError={statusQuery.isError} status={statusQuery.data?.status} />
        )}
        {isWafDeployed && <span className="text-xs text-content-muted font-mono">{instance.wafContainerName}</span>}
        <button onClick={() => leaveTo(`/containers/${instance.id}`)}
          className="inline-flex items-center gap-1 text-xs text-link hover:text-link-hover transition-colors">
          {t('waf:detail.openInstance')} <ArrowTopRightOnSquareIcon className="h-3 w-3" />
        </button>
      </>}
      actions={instance.wafEnabled && (
        <WafActionButtons isWafDeployed={isWafDeployed} runtimeStatus={statusQuery.data?.status}
          deploy={deploy} redeploy={redeploy} undeploy={undeploy} onRemove={handleRemoveWaf} />
      )}
      belowHeader={routingError && (
        <div className="mb-6">
          <WafRoutingErrorBanner message={routingError} onRetry={() => redeploy.mutate()} retryPending={redeploy.isPending} />
        </div>
      )}
      tabs={instance.wafEnabled ? {
        items: TABS.map(({ key, icon }) => ({ key, icon, label: t(`waf:detail.tabs.${key}`) })),
        active: activeTab,
        onChange: (key) => setActiveTab(key as TabKey),
      } : undefined}
    >
      {!instance.wafEnabled ? (
        <WafEnableEmptyState instanceId={instance.id} eligible={eligible} onEnabled={onRefresh} />
      ) : (
        <>
          {/* Panels stay mounted: unsaved edits survive a tab switch. The page owns its cards (card=false). */}
          <div hidden={activeTab !== 'config'} className="bg-surface-secondary rounded-xl border border-border p-6">
            <WafConfigGrid instance={instance} network={statusQuery.data?.network} />
            <div className="mt-6 pt-6 border-t border-border/50">
              <WafImageCard image={statusQuery.data?.image} isWafDeployed={isWafDeployed} update={redeploy} />
            </div>
          </div>
          <div hidden={activeTab !== 'domains'} className="bg-surface-secondary rounded-xl border border-border">
            <WafDomainsList instanceId={instance.id} eligible={eligible} onDirtyChange={setDirty} />
          </div>
          <div hidden={activeTab !== 'events'} className={activeTab === 'events' && isWafDeployed ? 'flex-1 min-h-0 flex flex-col' : undefined}>
            {isWafDeployed
              ? <WafEventsLog instanceId={instance.id} fill />
              : <p className="p-6 text-sm text-content-secondary bg-surface-secondary rounded-xl border border-border">{t('waf:detail.eventsNeedContainer')}</p>}
          </div>
        </>
      )}
    </DetailLayout>
  );
}
