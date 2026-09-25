import { useTranslation } from 'react-i18next';
import { useConfirm } from '../../hooks/useConfirm';
import { useWafStatus } from '../../hooks/useWafStatus';
import { useWafActions } from '../../hooks/useWafActions';
import WafStatusBadge from './WafStatusBadge';
import WafActionButtons from './WafActionButtons';
import WafConfigGrid from './WafConfigGrid';
import WafExclusionsPanel from './WafExclusionsPanel';
import WafRoutingErrorBanner from '../../components/waf/WafRoutingErrorBanner';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import type { TraefikInstance } from '../../types';

interface WafSectionProps {
  instance: TraefikInstance;
  onRefresh: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

/**
 * WAF card of the instance page's WAF tab (W3 will turn it into a summary +
 * link to /waf/:id). Composes the pieces the dedicated page uses on its own:
 * status badge + WafActionButtons (header), WafConfigGrid (read-only here —
 * mode/level are edited on the WAF page only), WafExclusionsPanel.
 */
export default function WafSection({ instance, onRefresh, onDirtyChange }: WafSectionProps) {
  const confirm = useConfirm();
  const { t } = useTranslation(['containers', 'common', 'waf']);
  // C3: real runtime state (docker inspect server-side).
  const statusQuery = useWafStatus(instance.id, instance.wafEnabled);
  const runtimeStatus = statusQuery.data?.status;
  const { deploy, undeploy, redeploy, routingError } = useWafActions(instance.id);
  const isWafDeployed = !!instance.wafContainerName;

  const handleRemoveWaf = async () => {
    if (await confirm({ title: t('waf:overview.undeployConfirmTitle'), message: t('waf:overview.undeployConfirmText'), confirmLabel: t('waf:overview.actionUndeploy'), variant: 'warning' })) {
      undeploy.mutate();
    }
  };

  return (
    <div className="bg-surface-secondary rounded-xl border border-border overflow-hidden">
      <div className="p-6 border-b border-border/50">
        <div className="flex items-start justify-between">
          <div className="flex items-start gap-4">
            <div className="p-3 rounded-xl bg-amber-500/20">
              <ShieldCheckIcon className="h-7 w-7 text-amber-400" />
            </div>
            <div>
              <div className="flex items-center gap-3 mb-1">
                <h3 className="text-lg font-semibold text-content-primary">Web Application Firewall</h3>
                <WafStatusBadge isLoading={statusQuery.isLoading} isError={statusQuery.isError} status={runtimeStatus} />
              </div>
              <p className="text-sm text-content-secondary">
                {isWafDeployed
                  ? <>Container: <span className="text-content-primary font-medium">{instance.wafContainerName}</span></>
                  : 'NGINX + ModSecurity v3 + OWASP CRS protection'}
              </p>
            </div>
          </div>
          <WafActionButtons isWafDeployed={isWafDeployed} runtimeStatus={runtimeStatus}
            deploy={deploy} redeploy={redeploy} undeploy={undeploy} onRemove={handleRemoveWaf} />
        </div>
        {routingError && (
          <div className="mt-4">
            <WafRoutingErrorBanner message={routingError} onRetry={() => redeploy.mutate()} retryPending={redeploy.isPending} />
          </div>
        )}
      </div>

      <div className="p-6 border-b border-border/50">
        <WafConfigGrid instance={instance} network={statusQuery.data?.network} />
      </div>

      {isWafDeployed && <WafExclusionsPanel instance={instance} onRefresh={onRefresh} onDirtyChange={onDirtyChange} />}
    </div>
  );
}
