import { Alert } from './DocHelpers';

export default function ServicesSection() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">Services</h2>
        <p className="text-gray-400">
          Backend application representation with health monitoring and lifecycle management.
        </p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Health Check Methods</h3>
        <div className="space-y-2">
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-green-500/20 text-green-300 rounded text-sm font-mono">TCP</span>
            <span className="text-gray-400 text-sm">Checks if the port is open (lightest option)</span>
          </div>
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-blue-500/20 text-blue-300 rounded text-sm font-mono">HEAD</span>
            <span className="text-gray-400 text-sm">HTTP HEAD request (no response body)</span>
          </div>
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-purple-500/20 text-purple-300 rounded text-sm font-mono">GET</span>
            <span className="text-gray-400 text-sm">Full HTTP GET request</span>
          </div>
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-cyan-500/20 text-cyan-300 rounded text-sm font-mono">ICMP</span>
            <span className="text-gray-400 text-sm">Ping check for network connectivity</span>
          </div>
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-gray-500/20 text-gray-300 rounded text-sm font-mono">NONE</span>
            <span className="text-gray-400 text-sm">Disabled</span>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Statuses</h3>
        <div className="flex flex-wrap gap-2">
          <span className="px-3 py-1 bg-green-500/20 text-green-300 rounded-full text-sm">ONLINE</span>
          <span className="px-3 py-1 bg-red-500/20 text-red-300 rounded-full text-sm">OFFLINE</span>
          <span className="px-3 py-1 bg-gray-500/20 text-gray-300 rounded-full text-sm">UNKNOWN</span>
          <span className="px-3 py-1 bg-amber-500/20 text-amber-300 rounded-full text-sm">MAINTENANCE</span>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Automated Health Checks</h3>
        <p className="text-gray-300 mb-3">
          A scheduler runs periodic health checks to continuously monitor service availability.
        </p>
        <div className="space-y-2 text-sm text-gray-400">
          <div className="flex items-start gap-2">
            <span className="text-primary-400 mt-0.5">&#x2022;</span>
            <span>Default check interval is <strong className="text-gray-300">30 seconds</strong>, configurable per service</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 mt-0.5">&#x2022;</span>
            <span>A service is marked <strong className="text-red-300">OFFLINE</strong> after <strong className="text-gray-300">3 consecutive failures</strong></span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-primary-400 mt-0.5">&#x2022;</span>
            <span>Notifications are sent automatically on status transitions (e.g. ONLINE to OFFLINE)</span>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Service Archiving</h3>
        <p className="text-gray-300 mb-3">
          Services are archived rather than permanently deleted, providing a safety net
          against accidental removal.
        </p>
        <Alert type="info">
          Archived services are automatically purged after <strong>30 days</strong>.
          Within that window, they can be restored to their previous state at any time.
        </Alert>
      </div>
    </div>
  );
}
