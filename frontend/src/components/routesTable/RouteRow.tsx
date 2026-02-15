import {
  CheckCircleIcon,
  XCircleIcon,
  GlobeAltIcon,
  ServerIcon,
  PencilIcon,
} from '@heroicons/react/24/outline';
import type { FlatRoute } from './types';

interface RouteRowProps {
  route: FlatRoute;
  idx: number;
  onEdit: (route: FlatRoute) => void;
}

export default function RouteRow({ route, idx, onEdit }: RouteRowProps) {
  return (
    <tr
      key={route.id || idx}
      className="hover:bg-gray-800/50 transition-colors"
    >
      {/* Status */}
      <td className="px-4 py-3">
        {route.enabled !== false ? (
          <CheckCircleIcon className="h-5 w-5 text-green-400" />
        ) : (
          <XCircleIcon className="h-5 w-5 text-red-400" />
        )}
      </td>

      {/* Domain */}
      <td className="px-4 py-3">
        <div className="flex items-center">
          <GlobeAltIcon className="h-4 w-4 text-green-400 mr-2" />
          <span className="text-white text-sm">{route.domainName}</span>
        </div>
      </td>

      {/* Subdomain */}
      <td className="px-4 py-3">
        <span className="text-white font-mono text-sm">
          {route.subdomain === '@' ? '(root)' : route.subdomain}
        </span>
        {route.pathPrefix && (
          <span className="text-gray-500 ml-1">{route.pathPrefix}</span>
        )}
      </td>

      {/* Target */}
      <td className="px-4 py-3">
        <div className="flex items-center">
          <ServerIcon className="h-4 w-4 text-orange-400 mr-2" />
          <span className="text-gray-300 font-mono text-sm">{route.serviceUrl}</span>
        </div>
      </td>

      {/* Options */}
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          {route.type && route.type !== 'HTTP' && (
            <span className={`px-2 py-0.5 text-xs rounded ${
              route.type === 'TCP'
                ? 'bg-cyan-500/20 text-cyan-300'
                : 'bg-amber-500/20 text-amber-300'
            }`}>
              {route.type}
            </span>
          )}
          {route.websocket && (
            <span className="px-2 py-0.5 text-xs rounded bg-purple-500/20 text-purple-300">WebSocket</span>
          )}
          {route.tlsEnabled && (
            <span className="px-2 py-0.5 text-xs rounded bg-green-500/20 text-green-300">TLS</span>
          )}
          {route.basicAuth && (
            <span className="px-2 py-0.5 text-xs rounded bg-yellow-500/20 text-yellow-300">Auth</span>
          )}
          {route.ipWhitelist?.length > 0 && (
            <span className="px-2 py-0.5 text-xs rounded bg-blue-500/20 text-blue-300">IP Filter</span>
          )}
        </div>
      </td>

      {/* Actions */}
      <td className="px-4 py-3">
        <button
          onClick={() => onEdit(route)}
          className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded transition-colors"
          title="Edit route"
        >
          <PencilIcon className="h-4 w-4" />
        </button>
      </td>
    </tr>
  );
}
