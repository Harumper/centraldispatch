import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowLeftIcon, ArrowTopRightOnSquareIcon, ShieldCheckIcon } from '@heroicons/react/24/outline';
import type { AxiosResponse } from 'axios';
import { traefikApi } from '../../services/api';
import { useWafStatus } from '../../hooks/useWafStatus';
import { useConfirm } from '../../hooks/useConfirm';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import WafSection from '../containers/WafSection';
import WafEnableEmptyState from '../containers/WafEnableEmptyState';
import WafStatusBadge from '../containers/WafStatusBadge';
import WafEventsLog from './WafEventsLog';
import type { TraefikInstance } from '../../types';

/**
 * /waf/:instanceId — dedicated WAF page (W1), replacing the side drawer of the
 * /waf overview. Same composition as the drawer and as the instance WAF tab:
 * WafSection (badge, config grid, exclusions, actions) + events log when a
 * container exists, or the enable CTA. Same ['waf-status', id] cache as the
 * overview rows. The "unsaved exclusions" protection moves from a close-guard
 * to a navigation guard: in-page links ask first, and a browser unload warns.
 */
export default function WafDetail() {
  const { instanceId } = useParams<{ instanceId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { t } = useTranslation(['waf', 'common']);
  const [dirty, setDirty] = useState(false);
  useUnsavedChanges(dirty);

  const { data: instance, isLoading } = useQuery<TraefikInstance>({
    queryKey: ['traefik-instance', instanceId],
    queryFn: () => traefikApi.getInstance(instanceId!).then((res: AxiosResponse) => res.data),
    enabled: !!instanceId,
  });
  const statusQuery = useWafStatus(instanceId ?? '', !!instance?.wafEnabled);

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
            </div>
          </div>
        </div>
        <button onClick={() => leaveTo(`/containers/${instance.id}`)}
          className="inline-flex items-center gap-1.5 text-sm text-primary-400 hover:text-primary-300 transition-colors">
          {t('waf:detail.openInstance')} <ArrowTopRightOnSquareIcon className="h-4 w-4" />
        </button>
      </div>

      {/* Same composition as the instance WAF tab: enable CTA when off. */}
      {instance.wafEnabled ? (
        <div className="space-y-6">
          <WafSection instance={instance} onRefresh={onRefresh} onDirtyChange={setDirty} />
          {instance.wafContainerName && <WafEventsLog instanceId={instance.id} />}
        </div>
      ) : (
        <WafEnableEmptyState instanceId={instance.id} onEnabled={onRefresh} />
      )}
    </div>
  );
}
