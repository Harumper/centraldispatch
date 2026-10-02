// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { endpoints } from './OvhCredentialForm';
import { formatDate } from '../../utils/formatDate';

interface InfoCardProps { label: string; value: string }
function InfoCard({ label, value }: InfoCardProps) {
  return (
    <div className="p-4 bg-surface-tertiary rounded-lg">
      <p className="text-xs text-content-muted mb-1">{label}</p>
      <p className="text-base text-content-primary">{value}</p>
    </div>
  );
}

export interface CredentialDetail {
  id: string;
  name: string;
  provider?: 'OVH' | 'CLOUDFLARE';
  endpoint?: string | null;
  isActive: boolean;
  lastUsedAt?: string | null;
  lastError?: string | null;
  createdAt: string;
  domains: { id: string; name: string }[];
  _count?: { domains?: number };
}

interface GeneralTabProps {
  credential: CredentialDetail;
  isEditing: boolean;
  editName: string;
  editEndpoint: string;
  setEditName: (v: string) => void;
  setEditEndpoint: (v: string) => void;
  onStartEdit: () => void;
  onSave: () => void;
  onCancel: () => void;
  onToggleActive: () => void;
}

const INPUT_CLASS = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';

export default function OvhGeneralTab({ credential, isEditing, editName, editEndpoint, setEditName,
  setEditEndpoint, onStartEdit, onSave, onCancel, onToggleActive }: GeneralTabProps) {
  const { t } = useTranslation(['ovh', 'common']);
  return (
    <div className="space-y-8">
      {/* Information Section */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('ovh:general.information')}</h3>
          {!isEditing ? (
            <div className="flex gap-3">
              <button onClick={onToggleActive}
                className={`text-sm ${credential.isActive ? 'text-amber-400 hover:text-amber-300' : 'text-green-400 hover:text-green-300'}`}>
                {credential.isActive ? t('common:deactivate', 'Deactivate') : t('common:activate', 'Activate')}
              </button>
              <button onClick={onStartEdit} className="text-sm text-primary-400 hover:text-primary-300">{t('common:edit')}</button>
            </div>
          ) : (
            <div className="flex gap-2">
              <button onClick={onCancel} className="text-sm text-content-secondary hover:text-content-primary">{t('common:cancel')}</button>
              <button onClick={onSave} className="text-sm text-primary-400 hover:text-primary-300 font-medium">{t('common:save')}</button>
            </div>
          )}
        </div>
        {!isEditing ? (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <InfoCard label={t('ovh:general.name')} value={credential.name} />
            <InfoCard label={t('ovh:provider')} value={credential.provider === 'CLOUDFLARE' ? 'Cloudflare' : 'OVH'} />
            {credential.provider !== 'CLOUDFLARE' && <InfoCard label={t('ovh:general.endpoint')} value={credential.endpoint ?? 'ovh-eu'} />}
            <InfoCard label={t('ovh:general.status')} value={credential.isActive ? t('common:status.active') : t('common:status.inactive')} />
            <InfoCard label={t('ovh:general.created')} value={formatDate(credential.createdAt)} />
            <InfoCard label={t('ovh:general.lastUsed')} value={credential.lastUsedAt ? formatDate(credential.lastUsedAt) : t('common:never')} />
            <InfoCard label={t('ovh:general.domains')} value={String(credential.domains.length)} />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-content-secondary mb-1">{t('ovh:general.name')}</label>
              <input type="text" value={editName} onChange={(e) => setEditName(e.target.value)}
                className={INPUT_CLASS} />
            </div>
            <div>
              <label className="block text-sm text-content-secondary mb-1">{t('ovh:general.endpoint')}</label>
              <select value={editEndpoint} onChange={(e) => setEditEndpoint(e.target.value)} className={INPUT_CLASS}>
                {endpoints.map((ep) => (
                  <option key={ep.value} value={ep.value}>{ep.label}</option>
                ))}
              </select>
            </div>
          </div>
        )}
        {credential.lastError && !credential.isActive && (
          <div className="mt-4 p-3 bg-red-500/10 border border-red-500/20 rounded-lg">
            <p className="text-sm text-red-400">Last error: {credential.lastError}</p>
          </div>
        )}
      </div>

    </div>
  );
}
