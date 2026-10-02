// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { Alert, CodeBlock } from './DocHelpers';

export default function BackendsSection() {
  const { t } = useTranslation(['docs']);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">{t('docs:backends.title')}</h2>
        <p className="text-gray-400">{t('docs:backends.subtitle')}</p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:backends.concept')}</h3>
        <p className="text-gray-300">{t('docs:backends.conceptDesc')}</p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:backends.example')}</h3>
        <p className="text-gray-300 mb-3">{t('docs:backends.exampleDesc')}</p>
        <CodeBlock>
{`${t('docs:backends.exampleNextcloud')}
${t('docs:backends.exampleGrafana')}
${t('docs:backends.examplePostgres')}`}
        </CodeBlock>
        <p className="text-sm text-gray-400 mt-3">{t('docs:backends.exampleChange')}</p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:backends.lifecycle')}</h3>
        <div className="space-y-2 text-sm text-gray-400">
          <div className="flex items-start gap-2">
            <span className="text-primary-400 mt-0.5">&#x2022;</span>
            <span>{t('docs:backends.lifecycleCreate')}</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 mt-0.5">&#x2022;</span>
            <span>{t('docs:backends.lifecycleAttach')}</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 mt-0.5">&#x2022;</span>
            <span>{t('docs:backends.lifecycleHealth')}</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 mt-0.5">&#x2022;</span>
            <span>{t('docs:backends.lifecycleUnused')}</span>
          </div>
        </div>
      </div>

      <Alert type="info">
        <span>{t('docs:backends.deletionDesc')}</span>
      </Alert>
    </div>
  );
}
