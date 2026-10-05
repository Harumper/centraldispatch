// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { Alert, CodeBlock } from './DocHelpers';

export default function LoadBalancerSection() {
  const { t } = useTranslation(['docs']);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">{t('docs:loadBalancer.title')}</h2>
        <p className="text-gray-400">{t('docs:loadBalancer.subtitle')}</p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:loadBalancer.strategies')}</h3>
        <div className="space-y-3">
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="font-medium text-white mb-1">{t('docs:loadBalancer.roundRobin')}</div>
            <p className="text-sm text-gray-400">{t('docs:loadBalancer.roundRobinDesc')}</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="font-medium text-white mb-1">{t('docs:loadBalancer.weighted')}</div>
            <p className="text-sm text-gray-400">{t('docs:loadBalancer.weightedDesc')}</p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="font-medium text-white mb-1">{t('docs:loadBalancer.failover')}</div>
            <p className="text-sm text-gray-400">{t('docs:loadBalancer.failoverDesc')}</p>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:loadBalancer.configuration')}</h3>
        <CodeBlock title={t('docs:loadBalancer.exampleCodeTitle')}>
{`Service: my-api
├── Load Balancer: Enabled
├── Strategy: Round Robin
├── Sticky Sessions: Enabled (cookie: lb_session)
├── Health Check: /health (interval: 10s)
│
└── Backends:
    ├── http://server1:3000 (weight: 1)
    ├── http://server2:3000 (weight: 1)
    └── http://server3:3000 (weight: 2)`}
        </CodeBlock>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:loadBalancer.stickySessions')}</h3>
        <p className="text-gray-400 mb-3">{t('docs:loadBalancer.stickySessionsDesc')}</p>
        <Alert type="info">{t('docs:loadBalancer.stickySessionsAlert')}</Alert>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:loadBalancer.healthChecks')}</h3>
        <p className="text-gray-400">{t('docs:loadBalancer.healthChecksDesc')}</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700">
            <div className="text-sm font-medium text-gray-300">{t('docs:loadBalancer.interval')}</div>
            <div className="text-xs text-gray-500">{t('docs:loadBalancer.intervalDesc')}</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700">
            <div className="text-sm font-medium text-gray-300">{t('docs:loadBalancer.timeout')}</div>
            <div className="text-xs text-gray-500">{t('docs:loadBalancer.timeoutDesc')}</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700">
            <div className="text-sm font-medium text-gray-300">{t('docs:loadBalancer.path')}</div>
            <div className="text-xs text-gray-500">{t('docs:loadBalancer.pathDesc')}</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700">
            <div className="text-sm font-medium text-gray-300">{t('docs:loadBalancer.passHostHeader')}</div>
            <div className="text-xs text-gray-500">{t('docs:loadBalancer.passHostHeaderDesc')}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
