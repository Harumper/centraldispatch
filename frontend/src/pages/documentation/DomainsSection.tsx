import { useTranslation } from 'react-i18next';
import { CodeBlock } from './DocHelpers';

export default function DomainsSection() {
  const { t } = useTranslation(['docs']);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">{t('docs:domains.title')}</h2>
        <p className="text-gray-400">{t('docs:domains.subtitle')}</p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:domains.certificateTypes')}</h3>
        <div className="space-y-2">
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-green-500/20 text-green-300 rounded text-sm">{t('docs:domains.certLetsencrypt')}</span>
            <span className="text-gray-400 text-sm">{t('docs:domains.certLetsencryptDesc')}</span>
          </div>
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-blue-500/20 text-blue-300 rounded text-sm">{t('docs:domains.certMkcert')}</span>
            <span className="text-gray-400 text-sm">{t('docs:domains.certMkcertDesc')}</span>
          </div>
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-purple-500/20 text-purple-300 rounded text-sm">{t('docs:domains.certManual')}</span>
            <span className="text-gray-400 text-sm">{t('docs:domains.certManualDesc')}</span>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:domains.routes')}</h3>
        <p className="text-gray-400 mb-3">{t('docs:domains.routesDesc')}</p>
        <CodeBlock title="Route example">
{`Route: api-route
├── Domain: example.com
├── Subdomain: api
├── Path Prefix: /v1
├── Service URL: http://api-service:3000
├── TLS: Enabled
├── WAF: Enabled (BLOCK, MEDIUM)
└── Middlewares: [https-redirect, compress]

Result: https://api.example.com/v1/* -> http://api-service:3000/*`}
        </CodeBlock>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:domains.routeTypes')}</h3>
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700 text-center">
            <div className="text-lg font-bold text-cyan-400">HTTP</div>
            <div className="text-xs text-gray-500">Layer 7</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700 text-center">
            <div className="text-lg font-bold text-amber-400">TCP</div>
            <div className="text-xs text-gray-500">Layer 4</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700 text-center">
            <div className="text-lg font-bold text-purple-400">UDP</div>
            <div className="text-xs text-gray-500">Layer 4</div>
          </div>
        </div>
      </div>
    </div>
  );
}
