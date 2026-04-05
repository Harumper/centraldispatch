import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Panel } from 'reactflow';
import { InformationCircleIcon } from '@heroicons/react/24/outline';

export default function CanvasControls() {
  const { t } = useTranslation(['canvas']);
  const [legendOpen, setLegendOpen] = useState(false);

  return (
    <Panel position="bottom-left">
      {!legendOpen ? (
        <button
          onClick={() => setLegendOpen(true)}
          className="flex items-center gap-1 px-3 py-2 bg-surface-secondary rounded-lg border border-border hover:bg-surface-tertiary transition-colors text-content-secondary"
        >
          <InformationCircleIcon className="h-4 w-4" />
          <span className="text-xs">{t('canvas:legend')}</span>
        </button>
      ) : (
        <div className="bg-surface-secondary rounded-lg border border-border p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-content-primary text-sm font-semibold">{t('canvas:legend')}</h3>
            <button
              onClick={() => setLegendOpen(false)}
              className="text-content-secondary hover:text-content-primary text-xs"
            >
              {t('canvas:hide')}
            </button>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex items-center">
              <div className="w-4 h-4 rounded bg-emerald-500 mr-2" />
              <span className="text-content-secondary">{t('canvas:nodeColors.internet')}</span>
            </div>
            <div className="flex items-center">
              <div className="w-4 h-4 rounded bg-purple-500 mr-2" />
              <span className="text-content-secondary">{t('canvas:nodeColors.master')}</span>
            </div>
            <div className="flex items-center">
              <div className="w-4 h-4 rounded bg-blue-500 mr-2" />
              <span className="text-content-secondary">{t('canvas:nodeColors.dispatcher')}</span>
            </div>
            <div className="flex items-center">
              <div className="w-4 h-4 rounded bg-amber-500 mr-2" />
              <span className="text-content-secondary">{t('canvas:nodeColors.waf')}</span>
            </div>
            <div className="flex items-center">
              <div className="w-4 h-4 rounded bg-green-500 mr-2" />
              <span className="text-content-secondary">{t('canvas:nodeColors.domain')}</span>
            </div>
            <div className="flex items-center">
              <div className="w-4 h-4 rounded bg-orange-500 mr-2" />
              <span className="text-content-secondary">{t('canvas:nodeColors.service')}</span>
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-border space-y-2 text-xs">
            <p className="text-content-secondary font-medium">{t('canvas:connections')}</p>
            <div className="flex items-center">
              <div className="w-6 h-0.5 bg-emerald-500 mr-2" />
              <span className="text-content-secondary">{t('canvas:connectionColors.internetTraefik')}</span>
            </div>
            <div className="flex items-center">
              <div className="w-6 h-0.5 bg-cyan-500 mr-2" />
              <span className="text-content-secondary">{t('canvas:connectionColors.traefikDomain')}</span>
            </div>
            <div className="flex items-center">
              <div className="w-6 h-0.5 bg-orange-500 mr-2" />
              <span className="text-content-secondary">{t('canvas:connectionColors.domainService')}</span>
            </div>
            <div className="flex items-center">
              <div className="w-6 h-0.5 bg-green-500 mr-2" />
              <span className="text-content-secondary">{t('canvas:connectionColors.traefikTraefik')}</span>
            </div>
            <div className="flex items-center">
              <div className="w-6 h-0.5 bg-amber-500 mr-2" />
              <span className="text-content-secondary">{t('canvas:connectionColors.waf')}</span>
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}
