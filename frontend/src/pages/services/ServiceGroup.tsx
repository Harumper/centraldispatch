import { ReactNode } from 'react';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  LockClosedIcon,
} from '@heroicons/react/24/outline';
import type { Service } from '../../types/models';

interface ServiceGroupProps {
  title: string;
  icon: ReactNode;
  services: Service[];
  isExpanded: boolean;
  onToggle: () => void;
  children: ReactNode;
}

export default function ServiceGroup({
  title,
  icon,
  services,
  isExpanded,
  onToggle,
  children,
}: ServiceGroupProps) {
  const onlineCount = services.filter(s => s.status === 'ONLINE').length;
  const totalCount = services.length;
  const hasSecure = services.some(s => s.routes?.some(r => r.tlsEnabled));

  return (
    <div className="bg-gray-800 rounded-xl border border-gray-700 overflow-hidden">
      {/* Accordion header */}
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between p-4 hover:bg-gray-750 transition-colors"
      >
        <div className="flex items-center gap-3">
          {isExpanded ? (
            <ChevronDownIcon className="h-5 w-5 text-gray-400" />
          ) : (
            <ChevronRightIcon className="h-5 w-5 text-gray-400" />
          )}
          {icon}
          <span className="text-white font-medium">{title}</span>
          {hasSecure && (
            <LockClosedIcon className="h-4 w-4 text-green-400" title="Services sécurisés (TLS)" />
          )}
        </div>
        <div className="flex items-center gap-3">
          <span className={`text-sm px-2 py-1 rounded ${
            onlineCount === totalCount
              ? 'bg-green-500/20 text-green-400'
              : onlineCount > 0
                ? 'bg-yellow-500/20 text-yellow-400'
                : 'bg-red-500/20 text-red-400'
          }`}>
            {onlineCount}/{totalCount} online
          </span>
        </div>
      </button>

      {/* Accordion content */}
      {isExpanded && (
        <div className="border-t border-gray-700 p-4 space-y-3">
          {children}
        </div>
      )}
    </div>
  );
}
