import type { Node } from 'reactflow';
import { Panel } from 'reactflow';
import DockerRoutesPanel from '../../components/DockerRoutesPanel';

interface CanvasControlsProps {
  selectedNode: Node | null;
}

/** Returns the detail page link for a given canvas node. */
function getNodeLink(node: Node): string {
  if (node.type === 'traefikNode') return `/traefik?id=${node.data.id}`;
  if (node.type === 'domainNode') return `/domains?id=${node.data.id}`;
  if (node.type === 'serviceNode') return `/services?id=${node.data.id}`;
  return '#';
}

export default function CanvasControls({ selectedNode }: CanvasControlsProps) {
  return (
    <>
      {/* Legend */}
      <Panel position="bottom-left">
        <div className="bg-gray-800 rounded-lg border border-gray-700 p-4">
          <h3 className="text-white text-sm font-semibold mb-3">Legend</h3>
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
              <span className="text-gray-300">Domain</span>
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
          <div className="mt-3 pt-3 border-t border-gray-700 text-xs space-y-1">
            <p className="text-gray-400">
              Drag from handles to connect
            </p>
            <p className="text-emerald-400/80">
              Click switches to toggle connections
            </p>
          </div>
        </div>
      </Panel>

      {/* Docker Routes + Selected Node Info */}
      <Panel position="bottom-right" className="flex flex-col gap-2">
        <DockerRoutesPanel />

        {selectedNode && (
          <div className="bg-gray-800 rounded-lg border border-gray-700 p-4 w-64">
            <h3 className="text-white font-semibold mb-2">
              {selectedNode.data.name || 'Internet'}
            </h3>
            <div className="space-y-1 text-sm text-gray-400">
              <p>Type: {(selectedNode.type ?? '').replace('Node', '')}</p>
              {selectedNode.data.role && <p>Role: {selectedNode.data.role}</p>}
              {selectedNode.data.status && <p>Status: {selectedNode.data.status}</p>}
              {selectedNode.data.provider && (
                <p>Provider: {selectedNode.data.provider}</p>
              )}
              {selectedNode.data.host && (
                <p className="font-mono text-xs">
                  {selectedNode.data.protocol}://{selectedNode.data.host}:{selectedNode.data.port}
                </p>
              )}
              {selectedNode.type === 'internetNode' && (
                <p className="text-emerald-400 text-xs">External traffic entrypoint</p>
              )}
            </div>
            {selectedNode.type !== 'internetNode' && (
              <div className="mt-3 pt-3 border-t border-gray-700">
                <a
                  href={getNodeLink(selectedNode)}
                  className="text-primary-400 hover:text-primary-300 text-sm"
                >
                  View details &rarr;
                </a>
              </div>
            )}
          </div>
        )}
      </Panel>
    </>
  );
}
