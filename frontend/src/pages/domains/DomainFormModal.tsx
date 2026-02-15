import { FormEvent } from 'react';
import type { Domain, TraefikInstance, OvhCredential, Route } from '../../types/models';
import GeneralTab from './GeneralTab';
import type { DomainFormData } from './GeneralTab';
import RoutesTab from './RoutesTab';
import DynHostTab from './DynHostTab';
import CertificateTab from './CertificateTab';

type ModalTab = 'general' | 'routes' | 'dynhost' | 'certificate';

interface WildcardAnalysis {
  missingWildcards?: { wildcard: string; subdomains: string[] }[];
  routesAnalyzed: number;
}

interface DomainFormModalProps {
  editingDomain: Domain | null;
  formData: DomainFormData;
  setFormData: React.Dispatch<React.SetStateAction<DomainFormData>>;
  activeTab: ModalTab;
  setActiveTab: (tab: ModalTab) => void;
  instances: TraefikInstance[] | undefined;
  ovhCredentials: OvhCredential[] | undefined;
  publicIp: string | undefined;
  wildcardAnalysis: WildcardAnalysis | null;
  isAnalyzingWildcards: boolean;
  onSyncWildcards: (domainId: string) => void;
  isSyncingWildcards: boolean;
  domainRoutes: Route[];
  setDomainRoutes: React.Dispatch<React.SetStateAction<Route[]>>;
  onSubmit: (e: FormEvent) => void;
  onClose: () => void;
}

const TAB_LABELS: Record<ModalTab, string> = {
  general: 'General',
  routes: 'Routes',
  dynhost: 'DynHost',
  certificate: 'Certificate',
};

const TABS: ModalTab[] = ['general', 'routes', 'dynhost', 'certificate'];

export default function DomainFormModal({
  editingDomain,
  formData,
  setFormData,
  activeTab,
  setActiveTab,
  instances,
  ovhCredentials,
  publicIp,
  wildcardAnalysis,
  isAnalyzingWildcards,
  onSyncWildcards,
  isSyncingWildcards,
  domainRoutes,
  setDomainRoutes,
  onSubmit,
  onClose,
}: DomainFormModalProps) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-gray-800 rounded-xl w-full max-w-2xl border border-gray-700 max-h-[90vh] overflow-hidden flex flex-col">
        {/* Modal Header */}
        <div className="p-6 border-b border-gray-700">
          <h2 className="text-xl font-semibold text-white">
            {editingDomain ? 'Edit Domain' : 'New Domain'}
          </h2>
          {editingDomain && (
            <div className="flex gap-2 mt-4">
              {TABS.map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`px-4 py-2 rounded-lg text-sm transition-colors ${
                    activeTab === tab
                      ? 'bg-primary-600 text-white'
                      : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                  }`}
                >
                  {TAB_LABELS[tab]}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto flex-1">
          {activeTab === 'general' && (
            <GeneralTab
              formData={formData}
              setFormData={setFormData}
              editingDomain={editingDomain}
              instances={instances}
              ovhCredentials={ovhCredentials}
              wildcardAnalysis={wildcardAnalysis}
              isAnalyzingWildcards={isAnalyzingWildcards}
              onSyncWildcards={onSyncWildcards}
              isSyncingWildcards={isSyncingWildcards}
              onSubmit={onSubmit}
              onCancel={onClose}
            />
          )}

          {activeTab === 'routes' && editingDomain && (
            <RoutesTab
              domain={editingDomain}
              domainRoutes={domainRoutes}
              setDomainRoutes={setDomainRoutes}
            />
          )}

          {activeTab === 'dynhost' && editingDomain && (
            <DynHostTab
              domain={editingDomain}
              publicIp={publicIp ?? null}
              onSwitchTab={setActiveTab as (tab: string) => void}
            />
          )}

          {activeTab === 'certificate' && editingDomain && (
            <CertificateTab domain={editingDomain} />
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-gray-700 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-gray-400 hover:text-white transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
