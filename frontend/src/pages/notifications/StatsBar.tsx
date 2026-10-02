// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  BellIcon,
  EnvelopeIcon,
  CheckCircleIcon,
  XCircleIcon,
  ClockIcon,
} from '@heroicons/react/24/outline';

interface StatsBarProps {
  channels: { total: number; enabled: number };
  logs: { total: number; successful: number; failed: number; successRate: number };
  eventCount: number;
}

export default function StatsBar({ channels, logs, eventCount }: StatsBarProps) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
      <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
        <div className="flex items-center gap-2 mb-2">
          <BellIcon className="w-5 h-5 text-primary-400" />
          <div className="text-sm text-gray-400">Channels</div>
        </div>
        <div className="text-2xl font-bold text-white">
          {channels.enabled}/{channels.total}
        </div>
        <div className="text-xs text-gray-500">enabled</div>
      </div>
      <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
        <div className="flex items-center gap-2 mb-2">
          <EnvelopeIcon className="w-5 h-5 text-blue-400" />
          <div className="text-sm text-gray-400">Sent</div>
        </div>
        <div className="text-2xl font-bold text-white">{logs.total}</div>
        <div className="text-xs text-gray-500">total notifications</div>
      </div>
      <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
        <div className="flex items-center gap-2 mb-2">
          <CheckCircleIcon className="w-5 h-5 text-green-400" />
          <div className="text-sm text-gray-400">Success Rate</div>
        </div>
        <div className="text-2xl font-bold text-green-400">{logs.successRate}%</div>
        <div className="text-xs text-gray-500">{logs.successful} successful</div>
      </div>
      <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
        <div className="flex items-center gap-2 mb-2">
          <XCircleIcon className="w-5 h-5 text-red-400" />
          <div className="text-sm text-gray-400">Failed</div>
        </div>
        <div className="text-2xl font-bold text-red-400">{logs.failed}</div>
        <div className="text-xs text-gray-500">notifications</div>
      </div>
      <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
        <div className="flex items-center gap-2 mb-2">
          <ClockIcon className="w-5 h-5 text-amber-400" />
          <div className="text-sm text-gray-400">Events</div>
        </div>
        <div className="text-2xl font-bold text-amber-400">{eventCount}</div>
        <div className="text-xs text-gray-500">event types available</div>
      </div>
    </div>
  );
}
