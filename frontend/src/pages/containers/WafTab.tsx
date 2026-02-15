import {
  ShieldCheckIcon,
  ShieldExclamationIcon,
  TrashIcon,
  XCircleIcon,
  DocumentTextIcon,
} from '@heroicons/react/24/outline';
import type { TraefikInstance, WafMode } from '../../types';

interface WafTabProps {
  wafContainers: TraefikInstance[];
  openExclusionsModal: (instance: TraefikInstance) => void;
  onUndeployWaf: (instanceId: string) => void;
  undeployWafPending: boolean;
  onViewDispatchers: () => void;
}

const getWafModeColor = (mode: WafMode): string => {
  switch (mode) {
    case 'BLOCK': return 'bg-red-500/20 text-red-300';
    case 'DETECT': return 'bg-yellow-500/20 text-yellow-300';
    default: return 'bg-gray-500/20 text-gray-300';
  }
};

export default function WafTab({ wafContainers, openExclusionsModal, onUndeployWaf, undeployWafPending, onViewDispatchers }: WafTabProps) {
  return (
    <div className="space-y-6">
      {/* WAF Info Banner */}
      <div className="bg-gradient-to-r from-amber-500/10 to-orange-500/10 border border-amber-500/30 rounded-xl p-5">
        <div className="flex items-start gap-4">
          <div className="p-3 rounded-xl bg-amber-500/20">
            <ShieldCheckIcon className="h-8 w-8 text-amber-400" />
          </div>
          <div className="flex-1">
            <h3 className="text-lg font-semibold text-white mb-1">Web Application Firewall</h3>
            <p className="text-gray-400 text-sm mb-3">
              NGINX + ModSecurity v3 + OWASP Core Rule Set protects your applications against common attacks (XSS, SQL injection, etc.)
            </p>
            <div className="flex flex-wrap gap-3 text-xs">
              <div className="flex items-center gap-1.5 bg-gray-800/50 px-3 py-1.5 rounded-lg">
                <span className="w-2 h-2 rounded-full bg-green-400"></span>
                <span className="text-gray-300">{wafContainers.length} active</span>
              </div>
              <div className="flex items-center gap-1.5 bg-gray-800/50 px-3 py-1.5 rounded-lg">
                <span className="text-gray-500">Architecture:</span>
                <span className="text-gray-300">Master &rarr; WAF &rarr; Dispatcher &rarr; Service</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {wafContainers.length > 0 ? (
        <div className="space-y-4">
          {wafContainers.map((instance) => (
            <div key={`waf-${instance.id}`} className="bg-gray-800 rounded-xl border border-gray-700 overflow-hidden">
              {/* Header */}
              <div className="p-5 border-b border-gray-700/50">
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-4">
                    <div className="p-3 rounded-xl bg-amber-500/20">
                      <ShieldCheckIcon className="h-7 w-7 text-amber-400" />
                    </div>
                    <div>
                      <div className="flex items-center gap-3 mb-1">
                        <h3 className="text-lg font-semibold text-white">{instance.wafContainerName}</h3>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-green-500/20 text-green-400">
                          <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse"></span>
                          Running
                        </span>
                      </div>
                      <p className="text-sm text-gray-400">
                        Protecting dispatcher: <span className="text-white font-medium">{instance.name}</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => openExclusionsModal(instance)}
                      className="flex items-center gap-2 px-3 py-2 bg-amber-500/20 text-amber-400 rounded-lg hover:bg-amber-500/30 transition-colors"
                    >
                      <ShieldExclamationIcon className="h-4 w-4" />
                      <span className="text-sm font-medium">Exclusions</span>
                      {instance.wafExclusions?.length > 0 && (
                        <span className="text-xs bg-amber-500/30 px-1.5 py-0.5 rounded">{instance.wafExclusions.length}</span>
                      )}
                    </button>
                    <button
                      onClick={() => {
                        if (confirm('Remove this WAF container?\n\nTraffic will go directly to the dispatcher without filtering.')) {
                          onUndeployWaf(instance.id);
                        }
                      }}
                      disabled={undeployWafPending}
                      className="flex items-center gap-2 px-3 py-2 bg-red-500/20 text-red-400 rounded-lg hover:bg-red-500/30 transition-colors disabled:opacity-50"
                    >
                      <TrashIcon className="h-4 w-4" />
                      <span className="text-sm font-medium">Remove</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Config Grid */}
              <div className="p-5">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="bg-gray-900/50 rounded-lg p-3">
                    <div className="text-xs text-gray-500 mb-1">Mode</div>
                    <div className="flex items-center gap-2">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-sm font-medium ${getWafModeColor(instance.wafMode)}`}>
                        {instance.wafMode === 'BLOCK' ? (<><XCircleIcon className="h-3.5 w-3.5" />Block</>) : (<><DocumentTextIcon className="h-3.5 w-3.5" />Detect</>)}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 mt-1">
                      {instance.wafMode === 'BLOCK' ? 'Malicious requests are blocked' : 'Attacks logged but allowed'}
                    </p>
                  </div>
                  <div className="bg-gray-900/50 rounded-lg p-3">
                    <div className="text-xs text-gray-500 mb-1">Paranoia Level</div>
                    <div className="flex items-center gap-2">
                      <span className={`text-sm font-medium ${
                        instance.wafLevel === 'LOW' ? 'text-green-400' :
                        instance.wafLevel === 'MEDIUM' ? 'text-blue-400' :
                        instance.wafLevel === 'HIGH' ? 'text-orange-400' : 'text-red-400'
                      }`}>
                        {instance.wafLevel === 'LOW' && 'Level 1 - Low'}
                        {instance.wafLevel === 'MEDIUM' && 'Level 2 - Medium'}
                        {instance.wafLevel === 'HIGH' && 'Level 3 - High'}
                        {instance.wafLevel === 'PARANOID' && 'Level 4 - Paranoid'}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 mt-1">
                      {instance.wafLevel === 'LOW' && 'Minimal false positives'}
                      {instance.wafLevel === 'MEDIUM' && 'Balanced protection'}
                      {instance.wafLevel === 'HIGH' && 'Aggressive filtering'}
                      {instance.wafLevel === 'PARANOID' && 'Maximum security'}
                    </p>
                  </div>
                  <div className="bg-gray-900/50 rounded-lg p-3">
                    <div className="text-xs text-gray-500 mb-1">Network</div>
                    <div className="text-sm text-gray-300 font-mono">{instance.dockerNetwork || 'traefik_network'}</div>
                    <p className="text-xs text-gray-500 mt-1">Docker network</p>
                  </div>
                  <div className="bg-gray-900/50 rounded-lg p-3">
                    <div className="text-xs text-gray-500 mb-1">Backend</div>
                    <div className="text-sm text-gray-300 font-mono truncate">{instance.containerName}:80</div>
                    <p className="text-xs text-gray-500 mt-1">Proxied to dispatcher</p>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-16 bg-gray-800 rounded-xl border border-gray-700">
          <ShieldCheckIcon className="h-16 w-16 text-gray-600 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-white mb-2">No WAF containers deployed</h3>
          <p className="text-gray-400 max-w-md mx-auto mb-6">
            To deploy a WAF container, edit a Dispatcher instance and enable the WAF option, then deploy the WAF using the card actions.
          </p>
          <div className="flex justify-center gap-3">
            <button onClick={onViewDispatchers} className="px-4 py-2 bg-gray-700 rounded-lg hover:bg-gray-600 text-white">
              View Dispatchers
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
