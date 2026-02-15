import { ChevronRightIcon } from '@heroicons/react/24/outline';
import { CodeBlock } from './DocHelpers';

export default function TraefikSection() {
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
