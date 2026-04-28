import { useTranslation } from 'react-i18next';

interface LBForm {
  loadBalancer: boolean;
  lbStrategy: string;
  lbStickySessions: boolean;
  lbCookieName: string;
  lbHealthCheck: boolean;
  lbHealthPath: string;
  lbHealthInterval: string;
  lbHealthTimeout: string;
  lbPassHostHeader: boolean;
  insecureSkipVerify: boolean;
}

interface Props<T extends LBForm> {
  form: T;
  setForm: React.Dispatch<React.SetStateAction<T>>;
}

const inputClass = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';
const checkboxClass = 'rounded bg-surface-tertiary border-border-secondary text-primary-500';

export default function LoadBalancerFields<T extends LBForm>({ form, setForm }: Props<T>) {
  const { t } = useTranslation(['services', 'common']);

  return (
    <div className="space-y-4 pt-4 border-t border-border">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-content-muted uppercase">{t('services:general.loadBalancer', 'Load balancer')}</h3>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={form.loadBalancer}
            onChange={e => setForm(f => ({ ...f, loadBalancer: e.target.checked }))}
            className={checkboxClass} />
          <span className="text-sm text-content-secondary">{t('common:enabled')}</span>
        </label>
      </div>
      <label className="flex items-start gap-3 p-3 bg-surface-tertiary/40 border border-border-secondary rounded-lg cursor-pointer hover:border-amber-500/40">
        <input type="checkbox" checked={form.insecureSkipVerify}
          onChange={e => setForm(f => ({ ...f, insecureSkipVerify: e.target.checked }))}
          className={`${checkboxClass} mt-0.5`} />
        <div className="flex-1">
          <span className="text-sm text-content-primary font-medium">Skip TLS verification</span>
          <p className="text-xs text-content-muted mt-0.5">
            Accept self-signed / mismatched certs on the backend (Proxmox, iDRAC, IPMI, …). Only enable for trusted LAN backends.
          </p>
        </div>
      </label>
      {form.loadBalancer && (
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-sm text-content-secondary mb-1 block">{t('services:general.lbStrategy', 'Strategy')}</label>
            <select value={form.lbStrategy} onChange={e => setForm(f => ({ ...f, lbStrategy: e.target.value }))} className={inputClass}>
              <option value="WRR">Weighted Round-Robin</option>
              <option value="STICKY">Sticky Sessions</option>
            </select>
          </div>
          <div>
            <label className="text-sm text-content-secondary mb-1 block">{t('services:general.lbCookieName', 'Cookie name (sticky)')}</label>
            <input type="text" value={form.lbCookieName} onChange={e => setForm(f => ({ ...f, lbCookieName: e.target.value }))} placeholder="traefik_sticky" className={inputClass} />
          </div>
          <label className="flex items-center gap-2 cursor-pointer col-span-2">
            <input type="checkbox" checked={form.lbStickySessions}
              onChange={e => setForm(f => ({ ...f, lbStickySessions: e.target.checked }))}
              className={checkboxClass} />
            <span className="text-sm text-content-secondary">{t('services:general.lbStickySessions', 'Enable sticky sessions')}</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer col-span-2">
            <input type="checkbox" checked={form.lbPassHostHeader}
              onChange={e => setForm(f => ({ ...f, lbPassHostHeader: e.target.checked }))}
              className={checkboxClass} />
            <span className="text-sm text-content-secondary">{t('services:general.lbPassHostHeader', 'Pass Host header')}</span>
          </label>
          <div className="col-span-2 pt-2 border-t border-border">
            <label className="flex items-center gap-2 cursor-pointer mb-3">
              <input type="checkbox" checked={form.lbHealthCheck}
                onChange={e => setForm(f => ({ ...f, lbHealthCheck: e.target.checked }))}
                className={checkboxClass} />
              <span className="text-sm text-content-secondary">{t('services:general.lbHealthCheck', 'Traefik health check')}</span>
            </label>
            {form.lbHealthCheck && (
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-content-secondary mb-1 block">{t('services:general.lbHealthPath', 'Path')}</label>
                  <input type="text" value={form.lbHealthPath} onChange={e => setForm(f => ({ ...f, lbHealthPath: e.target.value }))} placeholder="/health" className={inputClass} />
                </div>
                <div>
                  <label className="text-xs text-content-secondary mb-1 block">{t('services:general.lbHealthInterval', 'Interval')}</label>
                  <input type="text" value={form.lbHealthInterval} onChange={e => setForm(f => ({ ...f, lbHealthInterval: e.target.value }))} placeholder="30s" className={inputClass} />
                </div>
                <div>
                  <label className="text-xs text-content-secondary mb-1 block">{t('services:general.lbHealthTimeout', 'Timeout')}</label>
                  <input type="text" value={form.lbHealthTimeout} onChange={e => setForm(f => ({ ...f, lbHealthTimeout: e.target.value }))} placeholder="5s" className={inputClass} />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
