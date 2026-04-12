import { useTranslation } from 'react-i18next';
import { eventCategories } from './constants';
import type { ChannelDraftState, ChannelFieldErrors } from './ChannelNew';
import type { NotificationEvent } from '../../types';

const INPUT_CLASS =
  'w-full px-4 py-2.5 bg-surface-tertiary border rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';
const INPUT_OK = 'border-border-secondary';
const INPUT_ERR = 'border-red-500';

/* ---------- Type-specific configuration fields ---------- */

interface TypeFieldsProps {
  draft: ChannelDraftState;
  set: <K extends keyof ChannelDraftState>(key: K, value: ChannelDraftState[K]) => void;
  busy: boolean;
  errors: ChannelFieldErrors;
}

export function TypeSpecificFields({ draft, set, busy, errors }: TypeFieldsProps) {
  const { t } = useTranslation(['notifications']);
  const IC = `${INPUT_CLASS} ${errors.typeConfig ? INPUT_ERR : INPUT_OK}`;
  const IC_OK = `${INPUT_CLASS} ${INPUT_OK}`;

  if (draft.type === 'EMAIL') return (
    <div className="space-y-4 p-5 bg-surface-primary rounded-lg border border-border">
      <h4 className="text-sm font-medium text-content-secondary">{t('notifications:config.smtpConfiguration')}</h4>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.smtpHost')} *</label>
          <input type="text" value={draft.smtpHost} onChange={(e) => set('smtpHost', e.target.value)}
            placeholder="smtp.gmail.com" className={IC} disabled={busy} />
        </div>
        <div>
          <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.smtpPort')}</label>
          <input type="number" value={draft.smtpPort} onChange={(e) => set('smtpPort', e.target.value)}
            placeholder="587" className={IC_OK} disabled={busy} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.username')}</label>
          <input type="text" value={draft.smtpUser} onChange={(e) => set('smtpUser', e.target.value)}
            className={IC_OK} disabled={busy} />
        </div>
        <div>
          <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.password')}</label>
          <input type="password" value={draft.smtpPass} onChange={(e) => set('smtpPass', e.target.value)}
            className={IC_OK} disabled={busy} />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <input type="checkbox" checked={draft.smtpSecure} onChange={(e) => set('smtpSecure', e.target.checked)}
          className="rounded bg-surface-primary border-border-secondary text-primary-500" disabled={busy} />
        <span className="text-sm text-content-secondary">{t('notifications:config.useTls')}</span>
      </div>
      <div>
        <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.fromAddress')}</label>
        <input type="text" value={draft.emailFrom} onChange={(e) => set('emailFrom', e.target.value)}
          placeholder="CentralDispatch <alerts@example.com>" className={IC_OK} disabled={busy} />
      </div>
      <div>
        <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.recipientsComma')} *</label>
        <input type="text" value={draft.emailTo} onChange={(e) => set('emailTo', e.target.value)}
          placeholder="admin@example.com, ops@example.com" className={IC} disabled={busy} />
      </div>
      {errors.typeConfig && <p className="text-xs text-red-400">{errors.typeConfig}</p>}
    </div>
  );

  if (draft.type === 'DISCORD') return (
    <div className="space-y-4 p-5 bg-surface-primary rounded-lg border border-border">
      <h4 className="text-sm font-medium text-content-secondary">{t('notifications:config.discordConfiguration')}</h4>
      <div>
        <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.webhookUrl')} *</label>
        <input type="url" value={draft.discordWebhookUrl} onChange={(e) => set('discordWebhookUrl', e.target.value)}
          placeholder="https://discord.com/api/webhooks/..." className={IC} disabled={busy} />
        <p className="text-xs text-content-muted mt-1">{t('notifications:config.discordWebhookHint')}</p>
      </div>
      <div>
        <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.botUsername')}</label>
        <input type="text" value={draft.discordUsername} onChange={(e) => set('discordUsername', e.target.value)}
          placeholder="CentralDispatch" className={IC_OK} disabled={busy} />
      </div>
      {errors.typeConfig && <p className="text-xs text-red-400">{errors.typeConfig}</p>}
    </div>
  );

  return (
    <div className="space-y-4 p-5 bg-surface-primary rounded-lg border border-border">
      <h4 className="text-sm font-medium text-content-secondary">{t('notifications:config.signalConfiguration')}</h4>
      <p className="text-xs text-content-muted">{t('notifications:config.signalDescription')}</p>
      <div>
        <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.apiUrl')} *</label>
        <input type="url" value={draft.signalApiUrl} onChange={(e) => set('signalApiUrl', e.target.value)}
          placeholder="http://signal:8080" className={IC} disabled={busy} />
      </div>
      <div>
        <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.senderPhone')} *</label>
        <input type="text" value={draft.signalSenderNumber} onChange={(e) => set('signalSenderNumber', e.target.value)}
          placeholder="+33612345678" className={IC} disabled={busy} />
      </div>
      <div>
        <label className="block text-xs text-content-secondary mb-1">{t('notifications:config.recipientsPhoneComma')} *</label>
        <input type="text" value={draft.signalRecipients} onChange={(e) => set('signalRecipients', e.target.value)}
          placeholder="+33698765432, +33611223344" className={IC} disabled={busy} />
      </div>
      {errors.typeConfig && <p className="text-xs text-red-400">{errors.typeConfig}</p>}
    </div>
  );
}

/* ---------- Event subscription selector ---------- */

interface EventOption { value: NotificationEvent; label: string }

interface EventSelectorProps {
  events: EventOption[];
  selected: NotificationEvent[];
  onToggle: (ev: NotificationEvent) => void;
  onToggleAll: () => void;
}

export function EventSelector({ events, selected, onToggle, onToggleAll }: EventSelectorProps) {
  const { t } = useTranslation(['notifications']);
  return (
    <div>
      <div className="flex justify-between items-center mb-2">
        <label className="text-sm text-content-secondary">{t('notifications:events.eventsToNotify')}</label>
        <button type="button" onClick={onToggleAll} className="text-xs text-primary-400 hover:text-primary-300">
          {selected.length === events.length ? t('notifications:events.deselectAll') : t('notifications:events.selectAll')}
        </button>
      </div>
      <div className="max-h-60 overflow-y-auto space-y-3 p-3 bg-surface-primary rounded-lg border border-border">
        {Object.entries(eventCategories).map(([category, catEvents]) => (
          <div key={category}>
            <div className="text-xs font-medium text-content-muted uppercase mb-1">{category}</div>
            <div className="space-y-1">
              {catEvents.map((ev) => {
                const opt = events.find((e) => e.value === ev);
                if (!opt) return null;
                return (
                  <label key={ev} className={`flex items-center gap-2 p-2 rounded cursor-pointer ${
                    selected.includes(ev as NotificationEvent)
                      ? 'bg-primary-500/10 border border-primary-500/50' : 'hover:bg-surface-secondary'
                  }`}>
                    <input type="checkbox" checked={selected.includes(ev as NotificationEvent)}
                      onChange={() => onToggle(ev as NotificationEvent)}
                      className="rounded bg-surface-primary border-border-secondary text-primary-500" />
                    <span className="text-sm text-content-secondary">{opt.label}</span>
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
