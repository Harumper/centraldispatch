// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon, InformationCircleIcon } from '@heroicons/react/24/outline';
import type { TraefikInstance, TraefikRole } from '../../types/models';
import type { InstanceFormData } from './instanceFormTypes';
import WafFormFields from './WafFormFields';
import DockerProviderFields from './DockerProviderFields';
import HostPortWarning from '../../components/HostPortWarning';
import useHostPortConflicts from '../../hooks/useHostPortConflicts';

interface InstanceFormFieldsProps {
  formData: InstanceFormData;
  setFormData: (data: InstanceFormData) => void;
  masterInstances: TraefikInstance[];
}

const INPUT_CLASS =
  'w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500';

/**
 * New-instance fields. A dispatcher belongs behind a Master (parent required); the standalone
 * dispatcher is an explicit advanced option, because it publishes its own ports (clash with a
 * Master on the same host), needs entry points to get certificates, and gets no WAF.
 */
export default function InstanceFormFields({ formData, setFormData, masterInstances }: InstanceFormFieldsProps) {
  const { t } = useTranslation('containers');
  const isDispatcher = formData.role === 'DISPATCHER';
  const internal = isDispatcher && !formData.standalone;
  const exposed = formData.role === 'MASTER' || (isDispatcher && formData.standalone);
  const hostConflicts = useHostPortConflicts([formData.httpPort, formData.httpsPort, formData.dashboardPort], { enabled: exposed });

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="instance-name" className="block text-sm text-content-secondary mb-1">{t('form.name')} *</label>
        <input id="instance-name" type="text" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className={INPUT_CLASS} required />
      </div>
      <div>
        <label htmlFor="instance-description" className="block text-sm text-content-secondary mb-1">{t('form.description')}</label>
        <input id="instance-description" type="text" value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} className={INPUT_CLASS} />
      </div>
      <div>
        <label htmlFor="instance-role" className="block text-sm text-content-secondary mb-1">{t('form.role')}</label>
        <select id="instance-role" value={formData.role}
          onChange={(e) => setFormData({ ...formData, role: e.target.value as TraefikRole, standalone: false, parentId: e.target.value === 'DISPATCHER' && masterInstances.length === 1 ? masterInstances[0].id : '' })}
          className={INPUT_CLASS}>
          <option value="MASTER">{t('form.roleMaster')}</option>
          <option value="DISPATCHER">{t('form.roleDispatcher')}</option>
        </select>
        <p className="text-xs text-content-muted mt-1">{t('form.roleHelp')}</p>
      </div>

      {internal && (
        masterInstances.length > 0 ? (
          <div>
            <label htmlFor="instance-parent" className="block text-sm text-content-secondary mb-1">{t('form.parentInstance')} *</label>
            <select id="instance-parent" value={formData.parentId} onChange={(e) => setFormData({ ...formData, parentId: e.target.value })} className={INPUT_CLASS} required>
              <option value="" disabled>{t('form.parentChoose')}</option>
              {masterInstances.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
        ) : (
          <p role="alert" className="text-sm text-amber-300" data-testid="no-master">{t('form.noMasterYet')}</p>
        )
      )}

      {isDispatcher && (
        <label className="flex items-start gap-2 cursor-pointer">
          <input type="checkbox" checked={formData.standalone}
            onChange={(e) => setFormData({ ...formData, standalone: e.target.checked, parentId: e.target.checked ? '' : (masterInstances.length === 1 ? masterInstances[0].id : '') })}
            className="mt-0.5 rounded bg-surface-tertiary border-border-secondary text-primary-500" />
          <span className="text-sm text-content-secondary">{t('form.standaloneAdvanced')}</span>
        </label>
      )}
      {isDispatcher && formData.standalone && (
        <div role="note" className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-300" data-testid="standalone-warning">
          <ExclamationTriangleIcon className="h-5 w-5 shrink-0" /><span>{t('form.standaloneWarning')}</span>
        </div>
      )}

      {exposed && (
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label htmlFor="instance-http" className="block text-sm text-content-secondary mb-1">{t('form.httpPort')}</label>
            <input id="instance-http" type="number" value={formData.httpPort} onChange={(e) => setFormData({ ...formData, httpPort: e.target.value })} className={INPUT_CLASS} />
          </div>
          <div>
            <label htmlFor="instance-https" className="block text-sm text-content-secondary mb-1">{t('form.httpsPort')}</label>
            <input id="instance-https" type="number" value={formData.httpsPort} onChange={(e) => setFormData({ ...formData, httpsPort: e.target.value })} className={INPUT_CLASS} />
          </div>
          <div>
            <label htmlFor="instance-dashboard" className="block text-sm text-content-secondary mb-1">{t('form.dashboardPort')}</label>
            <input id="instance-dashboard" type="number" value={formData.dashboardPort} onChange={(e) => setFormData({ ...formData, dashboardPort: e.target.value })} placeholder={t('form.dashboardOptional')} className={INPUT_CLASS} />
          </div>
        </div>
      )}
      {exposed && <HostPortWarning conflicts={hostConflicts} />}

      <DockerProviderFields formData={formData} setFormData={setFormData} />

      {/* WAF: only on the Master → internal dispatcher path */}
      {internal ? (
        <WafFormFields formData={formData} setFormData={setFormData} />
      ) : (
        <p className="flex items-start gap-2 text-xs text-content-muted border-t border-border pt-4" data-testid="waf-note">
          <InformationCircleIcon className="h-4 w-4 shrink-0" /> {t('form.wafOnlyInternal')}
        </p>
      )}
    </div>
  );
}
