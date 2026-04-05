import { ChevronRightIcon } from '@heroicons/react/24/outline';
import { Alert } from './DocHelpers';

export default function ContainerUpdatesSection() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">Container Updates</h2>
        <p className="text-gray-400">
          Safe, automated container update workflow with pre-flight checks and rollback support.
        </p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Update Workflow</h3>
        <div className="flex items-center gap-2 text-sm flex-wrap mb-4">
          <span className="px-2 py-1 bg-blue-500/20 text-blue-300 rounded">Pre-flight</span>
          <ChevronRightIcon className="h-4 w-4 text-gray-500" />
          <span className="px-2 py-1 bg-cyan-500/20 text-cyan-300 rounded">Pull image</span>
          <ChevronRightIcon className="h-4 w-4 text-gray-500" />
          <span className="px-2 py-1 bg-amber-500/20 text-amber-300 rounded">Stop</span>
          <ChevronRightIcon className="h-4 w-4 text-gray-500" />
          <span className="px-2 py-1 bg-red-500/20 text-red-300 rounded">Remove</span>
          <ChevronRightIcon className="h-4 w-4 text-gray-500" />
          <span className="px-2 py-1 bg-green-500/20 text-green-300 rounded">Deploy</span>
          <ChevronRightIcon className="h-4 w-4 text-gray-500" />
          <span className="px-2 py-1 bg-green-500/20 text-green-300 rounded">Verify</span>
        </div>
        <div className="space-y-2 text-sm text-gray-400">
          <div className="flex items-start gap-2">
            <span className="text-primary-400 font-bold">1.</span>
            <span><strong className="text-gray-300">Pre-flight check</strong> — Compares the local image digest with the remote registry digest. If they match, the container is already up to date and the process stops.</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 font-bold">2.</span>
            <span><strong className="text-gray-300">Pull image</strong> — Downloads the latest image from the registry.</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 font-bold">3.</span>
            <span><strong className="text-gray-300">Stop container</strong> — Gracefully stops the running container.</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 font-bold">4.</span>
            <span><strong className="text-gray-300">Remove container</strong> — Removes the stopped container.</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 font-bold">5.</span>
            <span><strong className="text-gray-300">Deploy</strong> — Creates and starts a new container with the updated image, preserving the original configuration.</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 font-bold">6.</span>
            <span><strong className="text-gray-300">Verify health</strong> — Confirms the new container is running and healthy.</span>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Rollback</h3>
        <p className="text-gray-300">
          If the deployment step fails (container does not start or fails health check),
          an automatic rollback restores the previous container state so the service remains available.
        </p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Maintenance Windows</h3>
        <p className="text-gray-300 mb-3">
          Updates can be restricted to specific time windows to avoid disruptions during peak hours.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700">
            <div className="text-sm font-medium text-gray-300">Start hour</div>
            <div className="text-xs text-gray-500">When the maintenance window opens (e.g. 02:00)</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700">
            <div className="text-sm font-medium text-gray-300">End hour</div>
            <div className="text-xs text-gray-500">When the maintenance window closes (e.g. 06:00)</div>
          </div>
        </div>
      </div>

      <Alert type="info">
        Auto-update scheduling can be enabled per container. When combined with maintenance windows,
        updates are queued and applied only within the allowed time range.
      </Alert>
    </div>
  );
}
