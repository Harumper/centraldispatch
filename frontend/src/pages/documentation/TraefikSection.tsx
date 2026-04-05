import { ChevronRightIcon } from '@heroicons/react/24/outline';
import { Alert, CodeBlock } from './DocHelpers';

export default function TraefikSection() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">Traefik Instances</h2>
        <p className="text-gray-400">
          Management of Traefik instances with Master/Dispatcher support for distributed architectures.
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
              <li>&#x2022; Public entry point (ports 80/443)</li>
              <li>&#x2022; Manages Let&apos;s Encrypt certificates</li>
              <li>&#x2022; TLS termination</li>
              <li>&#x2022; Routes to internal Dispatchers</li>
            </ul>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-orange-500/50">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-3 h-3 rounded-full bg-orange-500" />
              <span className="font-medium text-white">DISPATCHER</span>
            </div>
            <ul className="text-sm text-gray-400 space-y-1">
              <li>&#x2022; Receives HTTP traffic from the Master</li>
              <li>&#x2022; Routes to backend services</li>
              <li>&#x2022; Can use the Docker Provider</li>
              <li>&#x2022; Environment isolation</li>
            </ul>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Entry Points</h3>
        <p className="text-gray-400 mb-3">
          Entry Points define the ports and protocols on which Traefik listens.
        </p>
        <CodeBlock title="Typical Entry Points">
{`web:        port 80   (HTTP)     -> Redirect to HTTPS
websecure:  port 443  (HTTPS)    -> TLS termination
ssh:        port 22   (TCP)      -> TCP passthrough
netbird:    port 33073 (UDP)     -> UDP passthrough`}
        </CodeBlock>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Lifecycle</h3>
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

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Container Updates</h3>
        <p className="text-gray-300 mb-3">
          Traefik containers can be updated in-place with a safe, automated workflow
          that minimizes downtime and includes automatic rollback.
        </p>
        <div className="space-y-2 text-sm text-gray-400">
          <div className="flex items-start gap-2">
            <span className="text-primary-400 font-bold">1.</span>
            <span><strong className="text-gray-300">Pre-flight check</strong> — Compares the local image digest with the remote registry to determine if an update is available</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 font-bold">2.</span>
            <span><strong className="text-gray-300">Pull image</strong> — Downloads the latest image from the registry</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 font-bold">3.</span>
            <span><strong className="text-gray-300">Stop container</strong> — Gracefully stops the running container</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 font-bold">4.</span>
            <span><strong className="text-gray-300">Remove &amp; deploy</strong> — Removes the old container and deploys a new one with the updated image</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 font-bold">5.</span>
            <span><strong className="text-gray-300">Verify health</strong> — Confirms the new container starts correctly</span>
          </div>
        </div>
        <Alert type="info">
          If the deployment fails, an <strong>automatic rollback</strong> restores the previous container state.
          Maintenance windows can be configured to restrict when updates are applied.
        </Alert>
      </div>
    </div>
  );
}
