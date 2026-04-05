import { useTranslation } from 'react-i18next';
import { Alert, CodeBlock } from './DocHelpers';

export default function DockerSection() {
  const { t } = useTranslation(['docs']);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">{t('docs:docker.title')}</h2>
        <p className="text-gray-400">{t('docs:docker.subtitle')}</p>
      </div>

      <Alert type="info">{t('docs:docker.alertAutoDiscovery')}</Alert>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:docker.configuration')}</h3>
        <ol className="list-decimal list-inside space-y-2 text-gray-300">
          <li>Enable the Docker Provider on the Traefik instance</li>
          <li>Specify the Docker network to watch</li>
          <li>Add Traefik labels to your containers</li>
        </ol>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">{t('docs:docker.dockerLabels')}</h3>
        <CodeBlock title="docker-compose.yml">
{`services:
  myapp:
    image: myapp:latest
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.myapp.rule=Host(\`app.example.com\`)"
      - "traefik.http.routers.myapp.entrypoints=websecure"
      - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
      - "traefik.http.services.myapp.loadbalancer.server.port=3000"
    networks:
      - traefik_network`}
        </CodeBlock>
      </div>

      <Alert type="warning">
        <strong>{t('docs:docker.alertExposedByDefault')}</strong> (recommended) — Containers must
        explicitly have <code className="bg-gray-700 px-1 rounded">traefik.enable=true</code> to be discovered.
      </Alert>
    </div>
  );
}
