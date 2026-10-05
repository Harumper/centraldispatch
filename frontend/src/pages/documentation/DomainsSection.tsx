// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { Alert, CodeBlock } from './DocHelpers';

const Bullets = ({ keys }: { keys: string[] }) => {
  const { t } = useTranslation(['docs']);
  return (
    <div className="space-y-2 text-sm text-gray-400">
      {keys.map((k) => (
        <div key={k} className="flex items-start gap-2"><span className="text-primary-400 mt-0.5">&#x2022;</span><span>{t(`docs:domains.${k}`)}</span></div>
      ))}
    </div>
  );
};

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
            <span className="px-2 py-0.5 bg-gray-500/20 text-gray-300 rounded text-sm">{t('docs:domains.certNone')}</span>
            <span className="text-gray-400 text-sm">{t('docs:domains.certNoneDesc')}</span>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:domains.wizardTitle')}</h3>
        <p className="text-gray-400 mb-3">{t('docs:domains.wizardDesc')}</p>
        <Bullets keys={['wizardStep1', 'wizardStep2', 'wizardStep3', 'wizardStep4', 'wizardStep5']} />
        <Alert type="warning">{t('docs:domains.wizardLocalSuffix')}</Alert>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:domains.acmeTitle')}</h3>
        <p className="text-gray-400 mb-3">{t('docs:domains.acmeDesc')}</p>
        <CodeBlock title={t('docs:domains.delegationCodeTitle')}>
{`_acme-challenge.lab.example.com.  CNAME  _acme-challenge.hub-zone.net.`}
        </CodeBlock>
        <Bullets keys={['acmeBullet1', 'acmeBullet2', 'acmeBullet3', 'acmeBullet4', 'acmeBullet5']} />
        <h4 className="text-base font-semibold text-white mt-6 mb-2">{t('docs:domains.acmeModesTitle')}</h4>
        <Bullets keys={['acmeModeDns', 'acmeModeHttp', 'acmeModeLocal']} />
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:domains.routes')}</h3>
        <p className="text-gray-400 mb-3">{t('docs:domains.routesDesc')}</p>
        <CodeBlock title={t('docs:domains.routeExampleTitle')}>
{`Route: api-route
├── Domain: example.com
├── Subdomain: api                 → Host(\`api.example.com\`)
├── Path prefix: /v1               (optional, strip prefix available)
├── Service: api-service           → backend 10.0.20.5:3000 (http)
├── TLS: enabled (Let's Encrypt via the ACME hub)
└── Middlewares: presets by name   (WAF is per DISPATCHER, not per route)

Result: https://api.example.com/v1/* -> http://10.0.20.5:3000/*`}
        </CodeBlock>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:domains.deletionTitle')}</h3>
        <p className="text-gray-400 mb-3">{t('docs:domains.deletionDesc')}</p>
        <Bullets keys={['deletionBullet1', 'deletionBullet2', 'deletionBullet3', 'deletionBullet4']} />
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:domains.routeTypes')}</h3>
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700 text-center">
            <div className="text-lg font-bold text-cyan-400">HTTP</div>
            <div className="text-xs text-gray-500">{t('docs:domains.layer7')}</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700 text-center">
            <div className="text-lg font-bold text-amber-400">TCP</div>
            <div className="text-xs text-gray-500">{t('docs:domains.layer4')}</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700 text-center">
            <div className="text-lg font-bold text-purple-400">UDP</div>
            <div className="text-xs text-gray-500">{t('docs:domains.layer4')}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
