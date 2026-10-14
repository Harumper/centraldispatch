// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { Domain } from '../../types/models';
import type { DomainFormData } from './GeneralTab';

interface WildcardAnalysis {
  missingWildcards?: { wildcard: string; subdomains: string[] }[];
  routesAnalyzed: number;
}

interface WildcardSansSectionProps {
  formData: DomainFormData;
  setFormData: React.Dispatch<React.SetStateAction<DomainFormData>>;
  editingDomain: Domain | null;
  wildcardAnalysis: WildcardAnalysis | null;
  isAnalyzingWildcards: boolean;
  onSyncWildcards: (domainId: string) => void;
  isSyncingWildcards: boolean;
}

export default function WildcardSansSection({
  formData,
  setFormData,
  editingDomain,
  wildcardAnalysis,
  isAnalyzingWildcards,
  onSyncWildcards,
  isSyncingWildcards,
}: WildcardSansSectionProps) {
  const { t } = useTranslation(['domains']);
  return (
    <div>
      <label className="block text-sm text-content-secondary mb-1">
        {t('domains:wildcards.label')}
      </label>

      {/* Auto-detection panel - only when editing existing domain */}
      {editingDomain && (
        <div className="mb-3 p-3 bg-surface-tertiary/50 rounded-lg border border-border-secondary">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm text-neutral font-medium">{t('domains:wildcards.autoDetection')}</span>
            {isAnalyzingWildcards ? (
              <span className="text-xs text-content-muted">{t('domains:wildcards.analyzing')}</span>
            ) : wildcardAnalysis?.missingWildcards && wildcardAnalysis.missingWildcards.length > 0 ? (
              <button
                type="button"
                onClick={() => onSyncWildcards(editingDomain.id)}
                disabled={isSyncingWildcards}
                className="px-3 py-1 text-xs bg-green-600 hover:bg-green-500 text-white rounded-lg transition-colors disabled:opacity-50"
              >
                {isSyncingWildcards ? t('domains:wildcards.syncing') : t('domains:wildcards.synchronize')}
              </button>
            ) : (
              <span className="text-xs text-green-400">OK</span>
            )}
          </div>

          {isAnalyzingWildcards ? (
            <div className="flex items-center gap-2 text-content-secondary text-sm">
              <div className="animate-spin h-4 w-4 border-2 border-primary-500 border-t-transparent rounded-full"></div>
              {t('domains:wildcards.analyzingRoutes')}
            </div>
          ) : wildcardAnalysis ? (
            <div className="space-y-2">
              {wildcardAnalysis.missingWildcards && wildcardAnalysis.missingWildcards.length > 0 ? (
                <div className="text-sm">
                  <span className="text-yellow-400">{t('domains:wildcards.missing')}</span>
                  <ul className="mt-1 space-y-1">
                    {wildcardAnalysis.missingWildcards.map((wc, i) => (
                      <li key={i} className="flex items-center gap-2 text-xs">
                        <span className="text-yellow-300 font-mono">{wc.wildcard}</span>
                        <span className="text-content-muted">&larr;</span>
                        <span className="text-content-secondary">
                          {wc.subdomains.slice(0, 3).join(', ')}
                          {wc.subdomains.length > 3 && ` +${wc.subdomains.length - 3}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : wildcardAnalysis.routesAnalyzed > 0 ? (
                <p className="text-xs text-green-400">
                  {t('domains:wildcards.allConfigured', { count: wildcardAnalysis.routesAnalyzed })}
                </p>
              ) : (
                <p className="text-xs text-content-muted">
                  {t('domains:wildcards.noSubSub')}
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-content-muted">
              {t('domains:wildcards.addRoutesHint')}
            </p>
          )}
        </div>
      )}

      {/* Manual wildcard list */}
      <div className="space-y-2">
        {(formData.wildcardSans || []).map((san, index) => (
          <div key={index} className="flex gap-2">
            <input
              type="text"
              value={san}
              onChange={(e) => {
                const newSans = [...formData.wildcardSans];
                newSans[index] = e.target.value;
                setFormData({ ...formData, wildcardSans: newSans });
              }}
              placeholder="*.api.example.com"
              className="flex-1 px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
            />
            <button
              type="button"
              onClick={() => {
                const newSans = formData.wildcardSans.filter((_, i) => i !== index);
                setFormData({ ...formData, wildcardSans: newSans });
              }}
              className="px-3 py-2 bg-red-600/20 text-red-400 rounded-lg hover:bg-red-600/30"
            >
              &#10005;
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => {
            setFormData({
              ...formData,
              wildcardSans: [...(formData.wildcardSans || []), `*.api.${formData.name || 'example.com'}`],
            });
          }}
          className="w-full px-4 py-2 bg-surface-tertiary border border-dashed border-gray-500 rounded-lg text-content-secondary hover:border-primary-500 hover:text-link"
        >
          {t('domains:wildcards.addManually')}
        </button>
      </div>
      <p className="text-xs text-content-muted mt-1">
        {t('domains:wildcards.hint')}
      </p>
    </div>
  );
}
