// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { ClipboardDocumentIcon, KeyIcon } from '@heroicons/react/24/outline';

interface Props { email: string; password: string; onDone: () => void }

/** One-time display of a generated temporary password (it is never shown again). */
export default function TemporaryPasswordNotice({ email, password, onDone }: Props) {
  const { t } = useTranslation(['users']);
  const copy = async () => { await navigator.clipboard.writeText(password); toast.success(t('users:security.copied')); };
  return (
    <div role="status" className="bg-surface-secondary rounded-xl border border-amber-500/40 p-8 space-y-4">
      <p className="flex items-center gap-2 text-amber-300 font-medium"><KeyIcon className="h-5 w-5" /> {t('users:form.tempPasswordTitle', { email })}</p>
      <p className="text-sm text-content-secondary">{t('users:form.tempPasswordHint')}</p>
      <div className="flex items-center gap-2">
        <code className="flex-1 font-mono text-content-primary bg-surface-tertiary rounded px-3 py-2 break-all" data-testid="new-user-temporary-password">{password}</code>
        <button type="button" onClick={copy} className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary hover:bg-surface-primary inline-flex items-center gap-1 text-sm">
          <ClipboardDocumentIcon className="h-4 w-4" /> {t('users:security.copy')}
        </button>
      </div>
      <p className="text-xs text-amber-300">{t('users:security.shownOnce')}</p>
      <div className="flex justify-end">
        <button type="button" onClick={onDone} className="px-6 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white">{t('users:security.done')}</button>
      </div>
    </div>
  );
}
