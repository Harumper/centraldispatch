import { useState } from 'react';
import { Panel } from 'reactflow';
import { InformationCircleIcon } from '@heroicons/react/24/outline';

export default function CanvasControls() {
  const [legendOpen, setLegendOpen] = useState(false);

  return (
    <Panel position="bottom-left">
      {!legendOpen ? (
        <button
          onClick={() => setLegendOpen(true)}
          className="flex items-center gap-1 px-3 py-2 bg-gray-800 rounded-lg border border-gray-700 hover:bg-gray-700 transition-colors text-gray-300"
        >
          <InformationCircleIcon className="h-4 w-4" />
          <span className="text-xs">Legend</span>
        </button>
      ) : (
        <div className="bg-gray-800 rounded-lg border border-gray-700 p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-white text-sm font-semibold">Legend</h3>
            <button
              onClick={() => setLegendOpen(false)}
              className="text-gray-400 hover:text-white text-xs"
            >
              Hide
            </button>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex items-center">
              <div className="w-4 h-4 rounded bg-emerald-500 mr-2" />
              <span className="text-gray-300">Internet</span>
            </div>
            <div className="flex items-center">
              <div className="w-4 h-4 rounded bg-purple-500 mr-2" />
              <span className="text-gray-300">Master Traefik</span>
            </div>
            <div className="flex items-center">
              <div className="w-4 h-4 rounded bg-blue-500 mr-2" />
              <span className="text-gray-300">Dispatcher Traefik</span>
            </div>
            <div className="flex items-center">
              <div className="w-4 h-4 rounded bg-amber-500 mr-2" />
              <span className="text-gray-300">WAF (ModSecurity)</span>
            </div>
            <div className="flex items-center">
              <div className="w-4 h-4 rounded bg-green-500 mr-2" />
              <span className="text-gray-300">Domain / Domain Block</span>
            </div>
            <div className="flex items-center">
              <div className="w-4 h-4 rounded bg-orange-500 mr-2" />
              <span className="text-gray-300">Service</span>
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-gray-700 space-y-2 text-xs">
            <p className="text-gray-400 font-medium">Connections</p>
            <div className="flex items-center">
              <div className="w-6 h-0.5 bg-emerald-500 mr-2" />
              <span className="text-gray-400">Internet &rarr; Traefik</span>
            </div>
            <div className="flex items-center">
              <div className="w-6 h-0.5 bg-cyan-500 mr-2" />
              <span className="text-gray-400">Traefik &rarr; Domain</span>
            </div>
            <div className="flex items-center">
              <div className="w-6 h-0.5 bg-orange-500 mr-2" />
              <span className="text-gray-400">Domain &rarr; Service</span>
            </div>
            <div className="flex items-center">
              <div className="w-6 h-0.5 bg-green-500 mr-2" />
              <span className="text-gray-400">Traefik &rarr; Traefik</span>
            </div>
            <div className="flex items-center">
              <div className="w-6 h-0.5 bg-amber-500 mr-2" />
              <span className="text-gray-400">WAF Connection</span>
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}
