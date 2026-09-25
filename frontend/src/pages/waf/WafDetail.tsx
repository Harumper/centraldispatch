import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeftIcon, ArrowTopRightOnSquareIcon, ShieldCheckIcon,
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
import WafExclusionsPanel from '../containers/WafExclusionsPanel';
import WafEnableEmptyState from '../containers/WafEnableEmptyState';
import WafRoutingErrorBanner from '../../components/waf/WafRoutingErrorBanner';
import WafEventsLog from './WafEventsLog';
import type { TraefikInstance } from '../../types';

type TabKey = 'config' | 'exclusions' | 'events';
const TABS: Array<{ key: TabKey; icon: typeof AdjustmentsHorizontalIcon }> = [
  { key: 'config', icon: AdjustmentsHorizontalIcon },
  { key: 'exclusions', icon: ShieldExclamationIcon },
  { key: 'events', icon: DocumentTextIcon },
];

/**
 * /waf/:instanceId — dedicated WAF page. W2: the page header owns the status
 * badge and the Deploy / Redeploy / Remove actions (one useWafActions), and the
 * content is tabbed: Configuration (grid with INLINE mode/level editing — the
 * single edit surface for them), Exclusions, Events. Tab panels stay mounted
 * (hidden) so unsaved edits survive a tab switch; leaving the page with unsaved
 * exclusions asks first, and a browser unload warns.
 */
export default function WafDetail() {
  const { instanceId } = useParams<{ instanceId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { t } = useTranslation(['waf', 'common']);
  const [dirty, setDirty] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('config');
  useUnsavedChanges(dirty);

  const { data: instance, isLoading } = useQuery<TraefikInstance>({
    queryKey: ['traefik-instance', instanceId],
    queryFn: () => traefikApi.getInstance(instanceId!).then((res: AxiosResponse) => res.data),
    enabled: !!instanceId,
  });
  const statusQuery = useWafStatus(instanceId ?? '', !!instance?.wafEnabled);
  const { deploy, undeploy, redeploy, updateSettings, routingError } = useWafActions(instanceId ?? '');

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

  const backButton = (
    <button onClick={() => leaveTo('/waf')} className="flex items-center gap-2 text-content-secondary hover:text-content-primary mb-6 transition-colors">
      <ArrowLeftIcon className="h-4 w-4" /> {t('common:back')}
    </button>
  );

  if (isLoading) {
    return <div className="p-8 flex justify-center py-24"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" /></div>;
  }
  if (!instance) {
    return (
      <div className="p-8">
        {backButton}
        <div className="text-center py-24 text-content-secondary">{t('common:errors.notFound')}</div>
      </div>
    );
  }

  const isWafDeployed = !!instance.wafContainerName;

  return (
    <div className="p-8 max-w-5xl mx-auto">
      {backButton}

      {/* Header — same skeleton as InstanceDetail / DomainDetail */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-xl bg-amber-500/20">
            <ShieldCheckIcon className="h-7 w-7 text-amber-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-content-primary">{instance.name}</h1>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-xs px-2 py-0.5 rounded bg-blue-500/20 text-blue-300">{instance.role}</span>
              {instance.wafEnabled && (
                <WafStatusBadge isLoading={statusQuery.isLoading} isError={statusQuery.isError} status={statusQuery.data?.status} />
              )}
              {isWafDeployed && <span className="text-xs text-content-muted font-mono">{instance.wafContainerName}</span>}
              <button onClick={() => leaveTo(`/containers/${instance.id}`)}
                className="inline-flex items-center gap-1 text-xs text-primary-400 hover:text-primary-300 transition-colors">
                {t('waf:detail.openInstance')} <ArrowTopRightOnSquareIcon className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
        {instance.wafEnabled && (
          <WafActionButtons isWafDeployed={isWafDeployed} runtimeStatus={statusQuery.data?.status}
            deploy={deploy} redeploy={redeploy} undeploy={undeploy} onRemove={handleRemoveWaf} />
        )}
      </div>
      {routingError && (
        <div className="mb-6">
          <WafRoutingErrorBanner message={routingError} onRetry={() => redeploy.mutate()} retryPending={redeploy.isPending} />
        </div>
      )}

      {!instance.wafEnabled ? (
        <WafEnableEmptyState instanceId={instance.id} onEnabled={onRefresh} />
      ) : (
        <>
          <div className="flex gap-2 mb-6 flex-wrap" role="tablist">
            {TABS.map(({ key, icon: Icon }) => (
              <button key={key} role="tab" aria-selected={activeTab === key} onClick={() => setActiveTab(key)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${
                  activeTab === key ? 'bg-primary-600 text-white' : 'bg-surface-secondary text-content-secondary hover:bg-surface-tertiary hover:text-content-primary'
                }`}>
                <Icon className="h-4 w-4" /> {t(`waf:detail.tabs.${key}`)}
              </button>
            ))}
          </div>

          {/* Panels stay mounted: unsaved edits survive a tab switch. */}
          <div hidden={activeTab !== 'config'} className="bg-surface-secondary rounded-xl border border-border p-6">
            <WafConfigGrid instance={instance} network={statusQuery.data?.network} updateSettings={updateSettings} />
          </div>
          <div hidden={activeTab !== 'exclusions'} className="bg-surface-secondary rounded-xl border border-border">
            {isWafDeployed
              ? <WafExclusionsPanel instance={instance} onRefresh={onRefresh} onDirtyChange={setDirty} />
              : <p className="p-6 text-sm text-content-secondary">{t('waf:detail.exclusionsNeedContainer')}</p>}
          </div>
          <div hidden={activeTab !== 'events'}>
            {isWafDeployed
              ? <WafEventsLog instanceId={instance.id} />
              : <p className="p-6 text-sm text-content-secondary bg-surface-secondary rounded-xl border border-border">{t('waf:detail.eventsNeedContainer')}</p>}
          </div>
        </>
      )}
    </div>
  );
}
