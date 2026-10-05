// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline';
import ExportModal from '../../components/ExportModal';
import type { TraefikInstance } from '../../types';

interface Props {
  traefikInstances?: TraefikInstance[];
}

export default function ExportPanel({ traefikInstances }: Props) {
  const { t } = useTranslation(['settings']);
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="flex items-center justify-between">
        <p className="text-sm text-content-secondary">
          {t('settings:importExport.exportDesc')}
        </p>
        <button onClick={() => setOpen(true)}
          className="flex items-center px-4 py-2 bg-primary-600 hover:bg-primary-500 text-content-primary rounded-lg transition-colors whitespace-nowrap ml-4">
          <ArrowDownTrayIcon className="h-4 w-4 mr-2" />{t('settings:importExport.exportButton')}
        </button>
      </div>

      <ExportModal isOpen={open} onClose={() => setOpen(false)} traefikInstances={traefikInstances} />
    </>
  );
}
