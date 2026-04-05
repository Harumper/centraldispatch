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
          Web application protection via NGINX + ModSecurity v3 with OWASP Core Rule Set (CRS) rules.
        </p>
      </div>

      <Alert type="info">
        ModSecurity v3 is the industry-standard open-source WAF, licensed under Apache 2.0.
        It uses OWASP CRS rules to protect against common web attacks (SQL Injection, XSS, etc.).
      </Alert>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Architecture</h3>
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
        <h3 className="text-lg font-semibold text-white mb-3">Activation</h3>
        <ol className="list-decimal list-inside space-y-2 text-gray-300">
          <li>
            <strong>Enable the WAF</strong> on the Dispatcher
            <span className="text-gray-500"> (Containers page &rarr; Edit &rarr; WAF Container)</span>
          </li>
          <li>
            <strong>Deploy the WAF container</strong> via the shield button
            <span className="text-gray-500"> (Containers page &rarr; Shield Icon)</span>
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
              Blocks malicious requests with a 403 error.
              Recommended for production.
            </p>
            <CodeBlock>SecRuleEngine On</CodeBlock>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="flex items-center gap-2 mb-2">
              <InformationCircleIcon className="h-5 w-5 text-blue-400" />
              <span className="font-medium text-white">DETECT</span>
            </div>
            <p className="text-sm text-gray-400">
              Logs threats without blocking. Useful for testing
              before switching to Block mode.
            </p>
            <CodeBlock>SecRuleEngine DetectionOnly</CodeBlock>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Security Levels (Paranoia Levels)</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-700">
                <th className="text-left py-2 px-3 text-gray-400">Level</th>
                <th className="text-left py-2 px-3 text-gray-400">PL</th>
                <th className="text-left py-2 px-3 text-gray-400">Threshold</th>
                <th className="text-left py-2 px-3 text-gray-400">Description</th>
              </tr>
            </thead>
            <tbody className="text-gray-300">
              <tr className="border-b border-gray-800">
                <td className="py-2 px-3"><span className="px-2 py-0.5 bg-green-500/20 text-green-300 rounded">LOW</span></td>
                <td className="py-2 px-3">1</td>
                <td className="py-2 px-3">10</td>
                <td className="py-2 px-3">Few false positives, basic protection</td>
              </tr>
              <tr className="border-b border-gray-800">
                <td className="py-2 px-3"><span className="px-2 py-0.5 bg-amber-500/20 text-amber-300 rounded">MEDIUM</span></td>
                <td className="py-2 px-3">2</td>
                <td className="py-2 px-3">5</td>
                <td className="py-2 px-3">Balanced (recommended)</td>
              </tr>
              <tr className="border-b border-gray-800">
                <td className="py-2 px-3"><span className="px-2 py-0.5 bg-orange-500/20 text-orange-300 rounded">HIGH</span></td>
                <td className="py-2 px-3">3</td>
                <td className="py-2 px-3">3</td>
                <td className="py-2 px-3">Stricter, may block legitimate traffic</td>
              </tr>
              <tr>
                <td className="py-2 px-3"><span className="px-2 py-0.5 bg-red-500/20 text-red-300 rounded">PARANOID</span></td>
                <td className="py-2 px-3">4</td>
                <td className="py-2 px-3">1</td>
                <td className="py-2 px-3">Maximum, blocks at the slightest doubt</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">OWASP CRS Protections</h3>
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
        <strong>Beware of false positives:</strong> Start in DETECT mode with a LOW level,
        then increase gradually after reviewing the logs.
      </Alert>
    </div>
  );
}
