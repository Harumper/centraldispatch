import { Alert, CodeBlock } from './DocHelpers';

export default function DockerSection() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">Docker Provider</h2>
        <p className="text-gray-400">
          Auto-decouverte des conteneurs Docker via labels Traefik.
        </p>
      </div>

      <Alert type="info">
        Le Docker Provider permet a Traefik de detecter automatiquement les conteneurs
        et de creer des routes basees sur leurs labels.
      </Alert>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Configuration</h3>
        <ol className="list-decimal list-inside space-y-2 text-gray-300">
          <li>Activer le Docker Provider sur l&apos;instance Traefik</li>
          <li>Specifier le reseau Docker a surveiller</li>
          <li>Ajouter les labels Traefik aux conteneurs</li>
        </ol>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Labels Docker</h3>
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
        <strong>exposedByDefault: false</strong> (recommande) - Les conteneurs doivent
        explicitement avoir <code className="bg-gray-700 px-1 rounded">traefik.enable=true</code> pour etre decouverts.
      </Alert>
    </div>
  );
}
