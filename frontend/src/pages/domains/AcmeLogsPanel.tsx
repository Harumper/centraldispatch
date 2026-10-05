// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

interface AcmeLogsPanelProps {
  lines: Array<{ type: string; message: string }>;
  error?: string;
  isLoading: boolean;
  onRefresh: () => void;
}

/** Collapsible "Recent ACME activity" block (moved verbatim out of CertificateTab). */
export default function AcmeLogsPanel({ lines, error, isLoading, onRefresh }: AcmeLogsPanelProps) {
  const { t } = useTranslation(['domains', 'common']);
  const [open, setOpen] = useState(false);
  const errorLines = lines.filter(l => /error|fail|invalid|denied|rate ?limit/i.test(l.message));
  const recentError = errorLines[errorLines.length - 1];

  return (
    <div className="bg-gray-700/30 border border-gray-600 rounded-lg overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between p-3 hover:bg-gray-700/50 transition-colors text-left"
      >
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-300 font-medium">{t('domains:acmeLogs.title')}</span>
          {recentError && !open && (
            <span className="text-xs px-2 py-0.5 bg-red-500/20 text-red-300 rounded">
              {t('domains:acmeLogs.errorsInWindow', { count: errorLines.length })}
            </span>
          )}
          {!recentError && lines.length > 0 && !open && (
            <span className="text-xs px-2 py-0.5 bg-green-500/20 text-green-300 rounded">
              {t('domains:acmeLogs.lines', { count: lines.length })}
            </span>
          )}
        </div>
        <span className="text-xs text-gray-500">{open ? t('domains:acmeLogs.hide') : t('domains:acmeLogs.show')}</span>
      </button>
      {open && (
        <div className="border-t border-gray-600 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs text-gray-400">
              {t('domains:acmeLogs.filteredHint')}
            </p>
            <button onClick={onRefresh} disabled={isLoading}
              className="text-xs text-primary-400 hover:text-primary-300">
              {isLoading ? t('common:loading') : t('domains:acmeLogs.refresh')}
            </button>
          </div>
          {error && (
            <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded p-2">
              {error}
            </div>
          )}
          {lines.length === 0 && !error && (
            <p className="text-xs text-gray-500 italic">{t('domains:acmeLogs.empty')}</p>
          )}
          {lines.length > 0 && (
            <pre className="bg-gray-900 text-xs text-gray-300 p-3 rounded overflow-x-auto max-h-80">
              {lines.map((l, i) => (
                <div key={i} className={/error|fail/i.test(l.message) ? 'text-red-300' : ''}>
                  {l.message}
                </div>
              ))}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
