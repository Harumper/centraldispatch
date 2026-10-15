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

  const undeploy = useMutation({
    mutationFn: () => traefikApi.undeployWaf(instanceId),
    onSuccess: () => { setRoutingError(null); toast.success(t('waf:toasts.removed')); invalidate(); },
    onError: (error: AxiosError<WafActionErrorBody>) => {
      toast.error(error.response?.data?.error || t('waf:toasts.removeFailed'));
      invalidate();
    },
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

  const updateSettings = useMutation({
    mutationFn: (data: { wafEnabled?: boolean; wafMode?: string; wafLevel?: string }) =>
      traefikApi.updateWafSettings(instanceId, data),
    // D2: settings record intent only — deploying stays an explicit action.
    onSuccess: (_res, variables) => {
      if (variables.wafEnabled === true) toast.success(t('containers:waf.enabledToast'));
      else toast.success(t('containers:waf.settingsSaved'));
      invalidate();
    },
    onError: (error: AxiosError<WafActionErrorBody>) => {
      const body = error.response?.data;
      if (body?.code === 'WAF_TERMINATION_CONFLICT') toast.error(t('containers:waf.terminationConflict', { domains: body.domains?.join(', ') }), { duration: 10_000 });
      else toast.error(body?.error || t('containers:waf.settingsFailed'));
      invalidate();
    },
  });

  return { deploy, undeploy, redeploy, updateSettings, routingError };
}
