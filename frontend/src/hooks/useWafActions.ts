// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { traefikApi } from '../services/api';
import type { AxiosError, AxiosResponse } from 'axios';

interface WafActionErrorBody {
  error?: string;
  code?: string;
  /** WAF_TERMINATION_CONFLICT: the domains terminating their TLS on this Dispatcher. */
  domains?: string[];
}

/** WAF lot C — the removal's outcome: the domains turned off, the Master's « recreate required » (null: unreadable). */
export interface WafRemoval { domains: string[]; master: { id: string; recreateRequired: boolean | null } | null }
type WafRemoveResponse = WafRemoval & { ok: true };

/** Deploy/redeploy responses carry the route-flip outcome (backend 2d58021d). */
interface WafDeployResponse {
  masterRoutingApplied?: boolean;
  masterRoutingError?: string;
}

/**
 * WAF actions for one dispatcher (used by the /waf rows and the /waf/:id page).
 * Every caller shares the ['waf-status', id] cache, so a deploy here refreshes
 * the instance tab's badge and vice-versa.
 *
 * `routingError` is the PERSISTENT "deployed but master route not flipped"
 * state (502 MASTER_ROUTING_NOT_APPLIED): the WAF runs but filters nothing —
 * a degraded security state that must not vanish like a toast. Cleared only
 * by a redeploy whose flip succeeds. (Lost on page reload: getWafStatus does
 * not expose masterRoutingApplied yet — documented post-v1 debt.)
 */
export function useWafActions(instanceId: string) {
  const queryClient = useQueryClient();
  const { t } = useTranslation(['waf', 'containers']);
  const [routingError, setRoutingError] = useState<string | null>(null);

  // Refresh REAL state even on failure: a failed deploy can leave a running
  // container, and the badge must reflect reality (same keys everywhere).
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['waf-status', instanceId] });
    queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
    queryClient.invalidateQueries({ queryKey: ['traefik-instance', instanceId] });
  };

  /** Success handler shared by deploy/redeploy: check the flip outcome. */
  const handleFlipOutcome = (res: AxiosResponse<WafDeployResponse>, successMsg: string) => {
    if (res.data?.masterRoutingApplied === false) {
      setRoutingError(res.data.masterRoutingError || t('waf:banner.unknownReason'));
    } else {
      setRoutingError(null);
      toast.success(successMsg);
    }
    invalidate();
  };

  const deploy = useMutation({
    mutationFn: () => traefikApi.deployWaf(instanceId),
    onSuccess: (res: AxiosResponse<WafDeployResponse>) =>
      handleFlipOutcome(res, t('waf:toasts.deployed')),
    onError: (error: AxiosError<WafActionErrorBody>) => {
      const body = error.response?.data;
      if (body?.code === 'MASTER_ROUTING_NOT_APPLIED') {
        // Persistent banner, NOT a toast: WAF up but traffic bypasses it.
        setRoutingError(body.error || t('waf:banner.unknownReason'));
      } else {
        toast.error(body?.error || t('waf:toasts.deployFailed'));
      }
      invalidate();
    },
  });

  // WAF lot C — « Remove the WAF »: every domain off, the container removed by the reconcile. The Master's
  // « recreate required » comes back with it and is kept (a notice on the page, not a toast that vanishes).
  const [removal, setRemoval] = useState<WafRemoval | null>(null);
  const remove = useMutation({
    mutationFn: () => traefikApi.removeWaf(instanceId),
    onSuccess: (res: AxiosResponse<WafRemoveResponse>) => {
      setRoutingError(null);
      setRemoval({ domains: res.data.domains, master: res.data.master });
      toast.success(t('waf:remove.done', { count: res.data.domains.length }));
      invalidate();
      queryClient.invalidateQueries({ queryKey: ['domains'] }); // their WAF went off
      if (res.data.master) queryClient.invalidateQueries({ queryKey: ['traefik-instance-version', res.data.master.id] });
    },
    onError: (error: AxiosError<WafActionErrorBody>) => {
      toast.error(error.response?.data?.error || t('waf:toasts.removeFailed'));
      invalidate();
    },
  });

  // WAF lot A — suspend / reactivate: reversible, hot reloaded; container, routing and wafEnabled kept.
  const setSuspended = useMutation({
    mutationFn: (suspended: boolean) => (suspended ? traefikApi.suspendWaf(instanceId) : traefikApi.resumeWaf(instanceId)),
    onSuccess: (_res, suspended) => { toast.success(t(suspended ? 'waf:suspend.done' : 'waf:suspend.resumed')); invalidate(); },
    onError: (error: AxiosError<WafActionErrorBody>) => { toast.error(error.response?.data?.error || t('waf:suspend.failed')); invalidate(); },
  });

  const redeploy = useMutation({
    mutationFn: () => traefikApi.redeployWaf(instanceId),
    onSuccess: (res: AxiosResponse<WafDeployResponse>) =>
      handleFlipOutcome(res, t('waf:toasts.redeployed')),
    onError: (error: AxiosError<WafActionErrorBody>) => {
      const body = error.response?.data;
      if (body?.code === 'MASTER_ROUTING_NOT_APPLIED') {
        setRoutingError(body.error || t('waf:banner.unknownReason'));
      } else {
        toast.error(body?.error || t('waf:toasts.redeployFailed'));
      }
      invalidate();
    },
  });

  // Brique 4: no Dispatcher-level settings any more — the WAF is set per domain (WAF page › Domains tab).
  return { deploy, remove, removal, setSuspended, redeploy, routingError };
}
