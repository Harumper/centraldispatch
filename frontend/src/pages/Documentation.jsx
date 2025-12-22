import { useState } from 'react';
import {
  BookOpenIcon,
  ShieldExclamationIcon,
  ServerStackIcon,
  GlobeAltIcon,
  CubeIcon,
  ScaleIcon,
  ArrowPathIcon,
  ChevronRightIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
} from '@heroicons/react/24/outline';

const sections = [
  { id: 'waf', name: 'WAF (ModSecurity)', icon: ShieldExclamationIcon },
  { id: 'load-balancer', name: 'Load Balancer', icon: ScaleIcon },
  { id: 'traefik', name: 'Traefik Instances', icon: ServerStackIcon },
  { id: 'domains', name: 'Domains & Routes', icon: GlobeAltIcon },
  { id: 'services', name: 'Services', icon: CubeIcon },
  { id: 'docker', name: 'Docker Provider', icon: ArrowPathIcon },
];

function Alert({ type, children }) {
  const styles = {
    info: 'bg-blue-500/10 border-blue-500/30 text-blue-200',
    warning: 'bg-amber-500/10 border-amber-500/30 text-amber-200',
    success: 'bg-green-500/10 border-green-500/30 text-green-200',
  };
  const icons = {
    info: InformationCircleIcon,
    warning: ExclamationTriangleIcon,
    success: CheckCircleIcon,
  };
  const Icon = icons[type];

  return (
    <div className={`flex gap-3 p-4 rounded-lg border ${styles[type]} my-4`}>
      <Icon className="h-5 w-5 flex-shrink-0 mt-0.5" />
      <div className="text-sm">{children}</div>
    </div>
  );
}

function CodeBlock({ children, title }) {
  return (
    <div className="my-4">
      {title && (
        <div className="bg-gray-700 text-gray-300 text-xs px-3 py-1 rounded-t-lg border-b border-gray-600">
          {title}
        </div>
      )}
      <pre className={`bg-gray-800 p-4 overflow-x-auto text-sm text-gray-300 ${title ? 'rounded-b-lg' : 'rounded-lg'}`}>
        <code>{children}</code>
      </pre>
    </div>
  );
}

function WafSection() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">Web Application Firewall (WAF)</h2>
        <p className="text-gray-400">
          Protection des applications web via NGINX + ModSecurity v3 avec les regles OWASP Core Rule Set (CRS).
        </p>
      </div>

      <Alert type="info">
        ModSecurity v3 est le WAF open-source de reference, sous licence Apache 2.0.
        Il utilise les regles OWASP CRS pour proteger contre les attaques web courantes (SQL Injection, XSS, etc).
      </Alert>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Architecture</h3>
        <CodeBlock>
{`Client -> Master Traefik -> WAF Container -> Dispatcher Traefik -> Service Backend
                              (NGINX + ModSecurity)
                                    |
                              Analyse requete
                              (OWASP CRS Rules)
                                    |
                              OK -> Passe
                              Suspect -> Block/Log`}
        </CodeBlock>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Activation</h3>
        <ol className="list-decimal list-inside space-y-2 text-gray-300">
          <li>
            <strong>Activer le WAF</strong> sur le Dispatcher
            <span className="text-gray-500"> (Page Containers → Edit → WAF Container)</span>
          </li>
          <li>
            <strong>Deployer le conteneur WAF</strong> via le bouton shield
            <span className="text-gray-500"> (Page Containers → Shield Icon)</span>
          </li>
        </ol>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Modes</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="flex items-center gap-2 mb-2">
              <ShieldExclamationIcon className="h-5 w-5 text-red-400" />
              <span className="font-medium text-white">BLOCK</span>
            </div>
            <p className="text-sm text-gray-400">
              Bloque les requetes malveillantes avec une erreur 403.
              Recommande pour la production.
            </p>
            <CodeBlock>SecRuleEngine On</CodeBlock>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="flex items-center gap-2 mb-2">
              <InformationCircleIcon className="h-5 w-5 text-blue-400" />
              <span className="font-medium text-white">DETECT</span>
            </div>
            <p className="text-sm text-gray-400">
              Log les menaces sans bloquer. Utile pour tester
              avant de passer en mode Block.
            </p>
            <CodeBlock>SecRuleEngine DetectionOnly</CodeBlock>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Niveaux de securite (Paranoia Levels)</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-700">
                <th className="text-left py-2 px-3 text-gray-400">Niveau</th>
                <th className="text-left py-2 px-3 text-gray-400">PL</th>
                <th className="text-left py-2 px-3 text-gray-400">Seuil</th>
                <th className="text-left py-2 px-3 text-gray-400">Description</th>
              </tr>
            </thead>
            <tbody className="text-gray-300">
              <tr className="border-b border-gray-800">
                <td className="py-2 px-3"><span className="px-2 py-0.5 bg-green-500/20 text-green-300 rounded">LOW</span></td>
                <td className="py-2 px-3">1</td>
                <td className="py-2 px-3">10</td>
                <td className="py-2 px-3">Peu de faux positifs, protection basique</td>
              </tr>
              <tr className="border-b border-gray-800">
                <td className="py-2 px-3"><span className="px-2 py-0.5 bg-amber-500/20 text-amber-300 rounded">MEDIUM</span></td>
                <td className="py-2 px-3">2</td>
                <td className="py-2 px-3">5</td>
                <td className="py-2 px-3">Equilibre (recommande)</td>
              </tr>
              <tr className="border-b border-gray-800">
                <td className="py-2 px-3"><span className="px-2 py-0.5 bg-orange-500/20 text-orange-300 rounded">HIGH</span></td>
                <td className="py-2 px-3">3</td>
                <td className="py-2 px-3">3</td>
                <td className="py-2 px-3">Plus strict, peut bloquer du trafic legitime</td>
              </tr>
              <tr>
                <td className="py-2 px-3"><span className="px-2 py-0.5 bg-red-500/20 text-red-300 rounded">PARANOID</span></td>
                <td className="py-2 px-3">4</td>
                <td className="py-2 px-3">1</td>
                <td className="py-2 px-3">Maximum, bloque au moindre doute</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Protections OWASP CRS</h3>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
          {[
            'SQL Injection',
            'Cross-Site Scripting (XSS)',
            'Path Traversal',
            'Remote Code Execution',
            'Local File Inclusion',
            'Remote File Inclusion',
            'Command Injection',
            'Protocol Attacks',
            'Scanner Detection',
          ].map((item) => (
            <div key={item} className="flex items-center gap-2 text-sm text-gray-300">
              <CheckCircleIcon className="h-4 w-4 text-green-400" />
              {item}
            </div>
          ))}
        </div>
      </div>

      <Alert type="warning">
        <strong>Attention aux faux positifs :</strong> Commencez en mode DETECT avec un niveau LOW,
        puis augmentez progressivement apres avoir verifie les logs.
      </Alert>
    </div>
  );
}

function LoadBalancerSection() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">Load Balancer</h2>
        <p className="text-gray-400">
          Repartition de charge entre plusieurs serveurs backend pour haute disponibilite et performance.
        </p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Strategies de repartition</h3>
        <div className="space-y-3">
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="font-medium text-white mb-1">Round Robin</div>
            <p className="text-sm text-gray-400">
              Distribution equitable entre tous les backends. Chaque requete va au serveur suivant.
            </p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="font-medium text-white mb-1">Weighted</div>
            <p className="text-sm text-gray-400">
              Distribution basee sur le poids de chaque backend. Un serveur avec weight=2 recoit 2x plus de trafic.
            </p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="font-medium text-white mb-1">Failover</div>
            <p className="text-sm text-gray-400">
              Utilise le premier backend disponible. Bascule sur le suivant uniquement si le premier est down.
            </p>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Configuration</h3>
        <CodeBlock title="Exemple de service avec Load Balancer">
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
        <h3 className="text-lg font-semibold text-white mb-3">Sticky Sessions</h3>
        <p className="text-gray-400 mb-3">
          Permet de maintenir un utilisateur sur le meme backend pendant toute sa session.
          Utile pour les applications avec etat cote serveur.
        </p>
        <Alert type="info">
          Un cookie est utilise pour identifier le backend assigne. Le nom du cookie est configurable.
        </Alert>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Health Checks</h3>
        <p className="text-gray-400">
          Traefik verifie regulierement la sante des backends et retire automatiquement
          ceux qui ne repondent pas.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700">
            <div className="text-sm font-medium text-gray-300">Intervalle</div>
            <div className="text-xs text-gray-500">Frequence des checks (ex: 10s, 30s)</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700">
            <div className="text-sm font-medium text-gray-300">Timeout</div>
            <div className="text-xs text-gray-500">Delai max de reponse (ex: 3s)</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700">
            <div className="text-sm font-medium text-gray-300">Path</div>
            <div className="text-xs text-gray-500">Endpoint a verifier (ex: /health)</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700">
            <div className="text-sm font-medium text-gray-300">Pass Host Header</div>
            <div className="text-xs text-gray-500">Transmet le header Host original</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function TraefikSection() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">Traefik Instances</h2>
        <p className="text-gray-400">
          Gestion des instances Traefik avec support Master/Dispatcher pour architectures distribuees.
        </p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Roles</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-gray-800 rounded-lg p-4 border border-primary-500/50">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-3 h-3 rounded-full bg-primary-500" />
              <span className="font-medium text-white">MASTER</span>
            </div>
            <ul className="text-sm text-gray-400 space-y-1">
              <li>• Point d&apos;entree public (ports 80/443)</li>
              <li>• Gere les certificats Let&apos;s Encrypt</li>
              <li>• Terminaison TLS</li>
              <li>• Route vers les Dispatchers internes</li>
            </ul>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-orange-500/50">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-3 h-3 rounded-full bg-orange-500" />
              <span className="font-medium text-white">DISPATCHER</span>
            </div>
            <ul className="text-sm text-gray-400 space-y-1">
              <li>• Recoit le trafic HTTP du Master</li>
              <li>• Route vers les services backend</li>
              <li>• Peut avoir le Docker Provider</li>
              <li>• Isolation par environnement</li>
            </ul>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Entry Points</h3>
        <p className="text-gray-400 mb-3">
          Les Entry Points definissent les ports et protocoles sur lesquels Traefik ecoute.
        </p>
        <CodeBlock title="Entry Points typiques">
{`web:        port 80   (HTTP)     → Redirect vers HTTPS
websecure:  port 443  (HTTPS)    → TLS termination
ssh:        port 22   (TCP)      → TCP passthrough
netbird:    port 33073 (UDP)     → UDP passthrough`}
        </CodeBlock>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Cycle de vie</h3>
        <div className="flex items-center gap-2 text-sm flex-wrap">
          <span className="px-2 py-1 bg-gray-700 text-gray-300 rounded">PENDING</span>
          <ChevronRightIcon className="h-4 w-4 text-gray-500" />
          <span className="px-2 py-1 bg-blue-500/20 text-blue-300 rounded">Deploy</span>
          <ChevronRightIcon className="h-4 w-4 text-gray-500" />
          <span className="px-2 py-1 bg-green-500/20 text-green-300 rounded">RUNNING</span>
          <ChevronRightIcon className="h-4 w-4 text-gray-500" />
          <span className="px-2 py-1 bg-red-500/20 text-red-300 rounded">STOPPED</span>
        </div>
      </div>
    </div>
  );
}

function DomainsSection() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">Domains & Routes</h2>
        <p className="text-gray-400">
          Configuration des domaines et regles de routage vers les services.
        </p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Types de certificats</h3>
        <div className="space-y-2">
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-green-500/20 text-green-300 rounded text-sm">LETSENCRYPT</span>
            <span className="text-gray-400 text-sm">Certificats automatiques via ACME (production)</span>
          </div>
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-blue-500/20 text-blue-300 rounded text-sm">MKCERT</span>
            <span className="text-gray-400 text-sm">Certificats locaux pour developpement</span>
          </div>
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-purple-500/20 text-purple-300 rounded text-sm">MANUAL</span>
            <span className="text-gray-400 text-sm">Certificats importes manuellement</span>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Routes</h3>
        <p className="text-gray-400 mb-3">
          Une route definit comment le trafic est dirige vers un service.
        </p>
        <CodeBlock title="Exemple de route">
{`Route: api-route
├── Domain: example.com
├── Subdomain: api
├── Path Prefix: /v1
├── Service URL: http://api-service:3000
├── TLS: Enabled
├── WAF: Enabled (BLOCK, MEDIUM)
└── Middlewares: [https-redirect, compress]

Resultat: https://api.example.com/v1/* → http://api-service:3000/*`}
        </CodeBlock>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Types de routes</h3>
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

function ServicesSection() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">Services</h2>
        <p className="text-gray-400">
          Representation des applications backend avec monitoring de sante.
        </p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Health Check Methods</h3>
        <div className="space-y-2">
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-green-500/20 text-green-300 rounded text-sm font-mono">TCP</span>
            <span className="text-gray-400 text-sm">Verifie si le port est ouvert (le plus leger)</span>
          </div>
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-blue-500/20 text-blue-300 rounded text-sm font-mono">HEAD</span>
            <span className="text-gray-400 text-sm">Requete HTTP HEAD (pas de body)</span>
          </div>
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-purple-500/20 text-purple-300 rounded text-sm font-mono">GET</span>
            <span className="text-gray-400 text-sm">Requete HTTP GET complete</span>
          </div>
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-gray-500/20 text-gray-300 rounded text-sm font-mono">NONE</span>
            <span className="text-gray-400 text-sm">Desactive</span>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Statuts</h3>
        <div className="flex flex-wrap gap-2">
          <span className="px-3 py-1 bg-green-500/20 text-green-300 rounded-full text-sm">ONLINE</span>
          <span className="px-3 py-1 bg-red-500/20 text-red-300 rounded-full text-sm">OFFLINE</span>
          <span className="px-3 py-1 bg-gray-500/20 text-gray-300 rounded-full text-sm">UNKNOWN</span>
          <span className="px-3 py-1 bg-amber-500/20 text-amber-300 rounded-full text-sm">MAINTENANCE</span>
        </div>
      </div>
    </div>
  );
}

function DockerSection() {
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

export default function Documentation() {
  const [activeSection, setActiveSection] = useState('waf');

  const renderSection = () => {
    switch (activeSection) {
      case 'waf':
        return <WafSection />;
      case 'load-balancer':
        return <LoadBalancerSection />;
      case 'traefik':
        return <TraefikSection />;
      case 'domains':
        return <DomainsSection />;
      case 'services':
        return <ServicesSection />;
      case 'docker':
        return <DockerSection />;
      default:
        return <WafSection />;
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <BookOpenIcon className="h-8 w-8 text-primary-500" />
          <h1 className="text-3xl font-bold text-white">Documentation</h1>
        </div>
        <p className="text-gray-400">
          Guide complet des fonctionnalites de Traefik Manager
        </p>
      </div>

      <div className="flex flex-col lg:flex-row gap-6">
        {/* Sidebar */}
        <div className="lg:w-64 flex-shrink-0">
          <nav className="lg:sticky lg:top-6 space-y-1">
            {sections.map((section) => {
              const Icon = section.icon;
              const isActive = activeSection === section.id;
              return (
                <button
                  key={section.id}
                  onClick={() => setActiveSection(section.id)}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-left transition-colors ${
                    isActive
                      ? 'bg-primary-500/20 text-primary-300 border border-primary-500/30'
                      : 'text-gray-400 hover:bg-gray-800 hover:text-white'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span className="font-medium">{section.name}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Content */}
        <div className="flex-1 bg-gray-800/50 rounded-xl border border-gray-700 p-6 lg:p-8">
          {renderSection()}
        </div>
      </div>
    </div>
  );
}
