// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { NotificationChannelType } from '../../types';

interface ChannelTypeSelectorProps {
  type: NotificationChannelType;
  setType: (v: NotificationChannelType) => void;
  channelTypeIcons: Record<string, React.ComponentType<{ className?: string }>>;
}

export function ChannelTypeSelector({ type, setType, channelTypeIcons }: ChannelTypeSelectorProps) {
  const { t } = useTranslation(['notifications']);

  return (
    <div>
      <label className="block text-sm font-medium text-content-secondary mb-2">{t('notifications:modal.channelType')}</label>
      <div className="grid grid-cols-3 gap-2">
        {(['EMAIL', 'DISCORD', 'SIGNAL'] as const).map((ct) => {
          const Icon = channelTypeIcons[ct];
          const isSelected = type === ct;
          return (
            <button key={ct} type="button" onClick={() => setType(ct)}
              className={`flex items-center justify-center gap-2 p-3 rounded-lg border ${
                isSelected ? 'border-primary-500 bg-primary-500/10 text-link' : 'border-border text-content-secondary hover:border-border-secondary'
              }`}>
              {Icon && <Icon className="w-5 h-5" />}
              <span>{ct}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
