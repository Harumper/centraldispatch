import {
  ShieldExclamationIcon,
  CheckCircleIcon,
  InformationCircleIcon,
} from '@heroicons/react/24/outline';
import { Alert, CodeBlock } from './DocHelpers';

export default function WafSection() {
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
