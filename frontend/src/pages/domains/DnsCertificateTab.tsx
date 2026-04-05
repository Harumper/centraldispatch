import DynHostTab from './DynHostTab';
import CertificateTab from './CertificateTab';
import type { Domain } from '../../types';

interface DnsCertificateTabProps {
  domain: Domain;
  publicIp: string | null;
  onSwitchTab?: (tab: string) => void;
}

export default function DnsCertificateTab({ domain, publicIp, onSwitchTab }: DnsCertificateTabProps) {
  return (
    <div className="space-y-8">
      {/* DynHost Section */}
      <div>
        <h3 className="text-lg font-semibold text-white mb-4 pb-2 border-b border-gray-700">
          DynHost
        </h3>
        <DynHostTab domain={domain} publicIp={publicIp} onSwitchTab={onSwitchTab} />
      </div>

      {/* Certificate Section */}
      <div>
        <h3 className="text-lg font-semibold text-white mb-4 pb-2 border-b border-gray-700">
          Certificate
        </h3>
        <CertificateTab domain={domain} />
      </div>
    </div>
  );
}
