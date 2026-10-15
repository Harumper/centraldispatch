// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  ShieldExclamationIcon,
  CheckCircleIcon,
  InformationCircleIcon,
} from '@heroicons/react/24/outline';
import { useTranslation } from 'react-i18next';
import { Alert, CodeBlock } from './DocHelpers';

export default function WafSection() {
  const { t } = useTranslation(['docs']);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-content-primary mb-2">{t('docs:waf.title')}</h2>
        <p className="text-content-secondary">{t('docs:waf.subtitle')}</p>
      </div>

      <Alert type="info">{t('docs:waf.alertModsecurity')}</Alert>
      {/* Track 1: the engine & ruleset — pinned image, honest versions, update = recreate */}
      <p className="text-sm text-content-secondary" data-testid="doc-waf-engine"><strong className="text-content-primary">{t('docs:waf.engineTitle')}</strong> — {t('docs:waf.engineDesc')}</p>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:waf.architecture')}</h3>
        <CodeBlock>
{`Client -> Master Traefik -> WAF Container -> Dispatcher Traefik -> Backend Service
                            (NGINX + ModSecurity)
                                  |
                            Request analysis
                            (OWASP CRS Rules)
                                  |
                            OK -> Pass through
                            Suspicious -> Block/Log`}
        </CodeBlock>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:waf.activation')}</h3>
        <p className="text-content-secondary text-sm mb-3">{t('docs:waf.activationScope')}</p>
        <ol className="list-decimal list-inside space-y-2 text-neutral">
          <li>
            <strong>{t('docs:waf.activationStep1Strong')}</strong>{' '}
            <span className="text-content-muted">{t('docs:waf.activationStep1Hint')}</span>
          </li>
          <li>
            <strong>{t('docs:waf.activationStep2Strong')}</strong>{' '}
            <span className="text-content-muted">{t('docs:waf.activationStep2Hint')}</span>
          </li>
        </ol>
        <div className="mt-3">
          <Alert type="info">{t('docs:waf.activationD2')}</Alert>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:waf.centralPage')}</h3>
        <p className="text-neutral text-sm">{t('docs:waf.centralPageDesc')}</p>
        <p className="text-content-muted text-xs mt-2">{t('docs:waf.eventsLimit')}</p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:waf.workflow')}</h3>
        <ol className="list-decimal list-inside space-y-2 text-neutral">
          {([1, 2, 3, 4, 5, 6] as const).map(n => (
            <li key={n}>{t(`docs:waf.workflowStep${n}`)}</li>
          ))}
        </ol>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:waf.degraded')}</h3>
        <Alert type="warning">{t('docs:waf.degradedDesc')}</Alert>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:waf.modes')}</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-surface-secondary rounded-lg p-4 border border-border">
            <div className="flex items-center gap-2 mb-2">
              <ShieldExclamationIcon className="h-5 w-5 text-red-400" />
              <span className="font-medium text-content-primary">{t('docs:waf.modeBlock')}</span>
            </div>
            <p className="text-sm text-content-secondary">{t('docs:waf.modeBlockDesc')}</p>
            <CodeBlock>SecRuleEngine On</CodeBlock>
          </div>
          <div className="bg-surface-secondary rounded-lg p-4 border border-border">
            <div className="flex items-center gap-2 mb-2">
              <InformationCircleIcon className="h-5 w-5 text-blue-400" />
              <span className="font-medium text-content-primary">{t('docs:waf.modeDetect')}</span>
            </div>
            <p className="text-sm text-content-secondary">{t('docs:waf.modeDetectDesc')}</p>
            <CodeBlock>SecRuleEngine DetectionOnly</CodeBlock>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:waf.securityLevels')}</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left py-2 px-3 text-content-secondary">{t('docs:waf.tableLevel')}</th>
                <th className="text-left py-2 px-3 text-content-secondary">{t('docs:waf.tablePL')}</th>
                <th className="text-left py-2 px-3 text-content-secondary">{t('docs:waf.tableThreshold')}</th>
                <th className="text-left py-2 px-3 text-content-secondary">{t('docs:waf.tableDescription')}</th>
              </tr>
            </thead>
            <tbody className="text-neutral">
              <tr className="border-b border-surface-secondary">
                <td className="py-2 px-3"><span className="px-2 py-0.5 badge-success rounded">{t('docs:waf.levelLow')}</span></td>
                <td className="py-2 px-3">1</td>
                <td className="py-2 px-3">10</td>
                <td className="py-2 px-3">{t('docs:waf.levelLowDesc')}</td>
              </tr>
              <tr className="border-b border-surface-secondary">
                <td className="py-2 px-3"><span className="px-2 py-0.5 badge-warning rounded">{t('docs:waf.levelMedium')}</span></td>
                <td className="py-2 px-3">2</td>
                <td className="py-2 px-3">5</td>
                <td className="py-2 px-3">{t('docs:waf.levelMediumDesc')}</td>
              </tr>
              <tr className="border-b border-surface-secondary">
                <td className="py-2 px-3"><span className="px-2 py-0.5 bg-orange-500/20 text-orange-300 rounded">{t('docs:waf.levelHigh')}</span></td>
                <td className="py-2 px-3">3</td>
                <td className="py-2 px-3">3</td>
                <td className="py-2 px-3">{t('docs:waf.levelHighDesc')}</td>
              </tr>
              <tr>
                <td className="py-2 px-3"><span className="px-2 py-0.5 badge-danger rounded">{t('docs:waf.levelParanoid')}</span></td>
                <td className="py-2 px-3">4</td>
                <td className="py-2 px-3">1</td>
                <td className="py-2 px-3">{t('docs:waf.levelParanoidDesc')}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:waf.owaspProtections')}</h3>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
          {(['sqli', 'xss', 'pathTraversal', 'rce', 'lfi', 'rfi', 'commandInjection', 'protocolAttacks', 'scannerDetection'] as const).map((key) => (
            <div key={key} className="flex items-center gap-2 text-sm text-neutral">
              <CheckCircleIcon className="h-4 w-4 text-green-400" />
              {t(`docs:waf.owasp.${key}`)}
            </div>
          ))}
        </div>
      </div>

      <Alert type="warning">
        <strong>{t('docs:waf.alertFalsePositives')}</strong> {t('docs:waf.alertFalsePositivesDesc')}
      </Alert>
    </div>
  );
}
