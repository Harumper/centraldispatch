// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * WAF lot A — Suspend / Reactivate, in the WAF page header: an OPERATIONAL, reversible action (never a Danger zone).
 * Suspending is confirmed (the blocking stops on every domain); reactivating restores each domain's own mode.
 */
import { useTranslation } from 'react-i18next';
import type { UseMutationResult } from '@tanstack/react-query';
import { PauseCircleIcon, PlayCircleIcon } from '@heroicons/react/24/outline';
import { useConfirm } from '../../hooks/useConfirm';
import { BTN_PRIMARY, BTN_SECONDARY } from '../../lib/ui';

interface Props { name: string; suspended: boolean; setSuspended: Pick<UseMutationResult<unknown, unknown, boolean>, 'mutate' | 'isPending'> }

export default function WafSuspendButton({ name, suspended, setSuspended }: Props) {
  const { t } = useTranslation('waf');
  const confirm = useConfirm();
  const onClick = async () => {
    if (!suspended && !(await confirm({ title: t('suspend.confirmTitle', { name }), message: t('suspend.confirmText', { name }), confirmLabel: t('suspend.action'), variant: 'warning' }))) return;
    setSuspended.mutate(!suspended);
  };
  const Icon = suspended ? PlayCircleIcon : PauseCircleIcon;
  return (
    <button type="button" onClick={() => void onClick()} disabled={setSuspended.isPending} data-testid={suspended ? 'waf-resume' : 'waf-suspend'}
      className={`${suspended ? BTN_PRIMARY : BTN_SECONDARY} inline-flex items-center gap-2 text-sm`}>
      <Icon className="h-4 w-4" />{t(suspended ? 'suspend.resumeAction' : 'suspend.action')}
    </button>
  );
}
