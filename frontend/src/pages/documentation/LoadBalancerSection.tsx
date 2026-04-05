import { Alert, CodeBlock } from './DocHelpers';

export default function LoadBalancerSection() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">Load Balancer</h2>
        <p className="text-gray-400">
          Traffic distribution across multiple backend servers for high availability and performance.
        </p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Distribution Strategies</h3>
        <div className="space-y-3">
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="font-medium text-white mb-1">Round Robin</div>
            <p className="text-sm text-gray-400">
              Fair distribution across all backends. Each request goes to the next server in turn.
            </p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="font-medium text-white mb-1">Weighted</div>
            <p className="text-sm text-gray-400">
              Distribution based on each backend&apos;s weight. A server with weight=2 receives twice as much traffic.
            </p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="font-medium text-white mb-1">Failover</div>
            <p className="text-sm text-gray-400">
              Uses the first available backend. Fails over to the next only if the primary is down.
            </p>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Configuration</h3>
        <CodeBlock title="Service with Load Balancer example">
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
          Keeps a user on the same backend for the duration of their session.
          Useful for applications with server-side state.
        </p>
        <Alert type="info">
          A cookie is used to identify the assigned backend. The cookie name is configurable.
        </Alert>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Health Checks</h3>
        <p className="text-gray-400">
          Traefik periodically checks backend health and automatically removes
          unresponsive servers from the pool.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700">
            <div className="text-sm font-medium text-gray-300">Interval</div>
            <div className="text-xs text-gray-500">Check frequency (e.g. 10s, 30s)</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700">
            <div className="text-sm font-medium text-gray-300">Timeout</div>
            <div className="text-xs text-gray-500">Maximum response delay (e.g. 3s)</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700">
            <div className="text-sm font-medium text-gray-300">Path</div>
            <div className="text-xs text-gray-500">Endpoint to check (e.g. /health)</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700">
            <div className="text-sm font-medium text-gray-300">Pass Host Header</div>
            <div className="text-xs text-gray-500">Forwards the original Host header</div>
          </div>
        </div>
      </div>
    </div>
  );
}
