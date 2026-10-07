// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * VPN tab → « Delete the backend », IN PLACE (no modal): the section turns into a confirmation
 * showing the commands that remove Nebula from the machine (CentralDispatch cannot reach it),
 * then deletes via the existing endpoint (revoke first, then delete). Services still using the
 * backend → 409 HAS_SERVICES: their names are listed and the section goes back to normal.
 */
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { ClipboardDocumentIcon, TrashIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { copyText } from '../../lib/clipboard';
import { remoteApi, type BlockingService } from './vpnApi';

/** The exact paths the install script writes (enrollCommand.ts): binary, /etc/nebula, the systemd unit. */
const UNINSTALL_COMMANDS = [
  'sudo systemctl disable --now nebula',
  'sudo rm -rf /etc/nebula /usr/local/bin/nebula /etc/systemd/system/nebula.service',
  'sudo systemctl daemon-reload',
];

type DeleteError = { response?: { data?: { code?: string; services?: BlockingService[] } } };
const DANGER_BTN = 'inline-flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 rounded-lg text-white disabled:opacity-50';

export default function RemoteDeleteSection({ backendId, onDeleted }: { backendId: string; onDeleted: () => void }) {
  const { t } = useTranslation(['vpn', 'common']);
  const [confirming, setConfirming] = useState(false);
  const [blocking, setBlocking] = useState<BlockingService[] | null>(null);
  const remove = useMutation({
    mutationFn: () => remoteApi.remove(backendId),
    onSuccess: () => { toast.success(t('vpn:panel.deleted')); onDeleted(); },
    onError: (e: DeleteError) => {
      setConfirming(false);
      if (e.response?.data?.code === 'HAS_SERVICES') setBlocking(e.response.data.services ?? []);
      else toast.error(t('vpn:remote.errors.generic'));
    },
  });
  const commands = UNINSTALL_COMMANDS.join('\n');

  return (
    <div className="p-4 bg-red-500/5 border border-red-500/30 rounded-lg space-y-3" data-testid="remote-delete">
      {!confirming && <p className="text-sm text-content-secondary">{t('vpn:panel.deleteHelp')}</p>}
      {blocking && !confirming && (
        <div role="alert" className="text-sm text-yellow-300 bg-yellow-500/10 border border-yellow-500/20 rounded-lg p-3" data-testid="remote-blocking">
          <p>{t('vpn:panel.blocked')}</p>
          <ul className="list-disc list-inside mt-1">
            {blocking.map((b) => <li key={b.id}>{b.name}{b.archived && ` ${t('vpn:panel.archived')}`}</li>)}
          </ul>
          <p className="mt-2 text-xs">{t(blocking.some((b) => b.archived) ? 'vpn:panel.blockedArchivedHint' : 'vpn:panel.blockedHint')}</p>
        </div>
      )}
      {confirming ? (
        <div className="space-y-3" data-testid="remote-delete-confirm">
          <p className="flex items-start gap-2 text-sm text-amber-300">
            <ExclamationTriangleIcon className="h-5 w-5 shrink-0" /><span>{t('vpn:panel.uninstallRevoke')}</span>
          </p>
          <p className="text-sm text-content-secondary">{t('vpn:panel.uninstallIntro')}</p>
          <div className="relative">
            <pre className="text-xs font-mono bg-surface-primary border border-border rounded-lg p-3 pr-12 whitespace-pre-wrap break-all" data-testid="remote-uninstall-commands">{commands}</pre>
            <button type="button" aria-label={t('vpn:copy')} className="absolute top-2 right-2 p-2 text-content-secondary hover:text-content-primary" onClick={() => copyText(commands, t('vpn:copied'))}>
              <ClipboardDocumentIcon className="h-5 w-5" />
            </button>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => remove.mutate()} disabled={remove.isPending} className={DANGER_BTN}>
              <TrashIcon className="h-4 w-4" />{t('vpn:panel.confirmDelete')}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={remove.isPending} className="px-4 py-2 text-content-secondary hover:text-content-primary">{t('common:cancel')}</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => { setBlocking(null); setConfirming(true); }} className={DANGER_BTN}>
          <TrashIcon className="h-4 w-4" />{t('vpn:panel.delete')}
        </button>
      )}
    </div>
  );
}
