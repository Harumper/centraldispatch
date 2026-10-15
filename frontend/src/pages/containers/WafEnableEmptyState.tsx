// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import { traefikApi } from '../../services/api';
import type { AxiosError } from 'axios';

interface WafEnableEmptyStateProps {
  instanceId: string;
  onEnabled: () => void;
}

/**
 * Empty state of the WAF tab when wafEnabled is false (C1: the tab is now
 * always visible for a DISPATCHER). Enabling only records the intent via
 * PATCH /waf/settings — deploying the container stays a separate, explicit
 * action (D2): the WAF page then offers "Deploy WAF" in its header.
 */
export default function WafEnableEmptyState({ instanceId, onEnabled }: WafEnableEmptyStateProps) {
  const { t } = useTranslation('containers');

  const enableMutation = useMutation({
    mutationFn: () => traefikApi.updateWafSettings(instanceId, { wafEnabled: true }),
    onSuccess: () => {
      toast.success(t('waf.enabledToast'));
      onEnabled();
    },
    onError: (error: AxiosError<{ error?: string; code?: string; domains?: string[] }>) => {
      const body = error.response?.data;
      // Track 1 lot 2: refused, never silently neutralized — name the domains to move first.
      if (body?.code === 'WAF_TERMINATION_CONFLICT') toast.error(t('waf.terminationConflict', { domains: body.domains?.join(', ') }), { duration: 10_000 });
      else toast.error(body?.error || t('waf.settingsFailed'));
    },
  });

  return (
    <div className="text-center py-16">
      <ShieldCheckIcon className="h-16 w-16 text-content-muted mx-auto mb-4" />
      <h3 className="text-lg font-medium text-content-primary mb-2">{t('waf.notEnabledTitle')}</h3>
      <p className="text-content-secondary max-w-md mx-auto mb-6">{t('waf.notEnabledText')}</p>
      <button
        onClick={() => enableMutation.mutate()}
        disabled={enableMutation.isPending}
        className="inline-flex items-center gap-2 px-4 py-2 bg-amber-600 rounded-lg hover:bg-amber-700 transition-colors text-white disabled:opacity-50"
      >
        <ShieldCheckIcon className="h-4 w-4" />
        {enableMutation.isPending ? t('waf.enabling') : t('waf.enableCta')}
      </button>
    </div>
  );
}
