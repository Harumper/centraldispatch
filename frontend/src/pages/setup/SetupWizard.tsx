// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef, useState, type FormEvent, type ReactElement } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { RocketLaunchIcon } from '@heroicons/react/24/outline';
import type { AxiosResponse } from 'axios';
import { setupApi, settingsApi, traefikApi } from '../../services/api';
import { getApiErrorMessage } from '../../lib/apiError';
import { ACME_PRODUCTION, ACME_STAGING } from '../../lib/acmeServer';
import { passwordProblem } from '../../lib/passwordStrength';
import { useAuthStore } from '../../stores/authStore';
import { useSetupStatus, useMarkSetupDone } from '../../hooks/useSetupStatus';
import { useStepSettle } from '../../hooks/useStepSettle';
import NewPageHeader from '../../components/NewPageHeader';
import Stepper from '../../components/Stepper';
import type { AppSettings } from '../../types/models';
import StepAdmin from './StepAdmin';
import StepNetwork from './StepNetwork';
import StepAcme from './StepAcme';
import StepMaster from './StepMaster';
import StepDone from './StepDone';
import { INSTANCE_NAME_RE, SETUP_INITIAL, SETUP_STEPS, parseLanRanges, type SetupStepKey, type SetupValues } from './setupTypes';

const ADMIN_ERROR_CODES = new Set(['INVALID_TOKEN', 'WEAK_PASSWORD', 'ADMIN_EXISTS', 'EMAIL_TAKEN', 'SETUP_DONE', 'LOCAL_AUTH_DISABLED']);

/**
 * First-run onboarding, full page and outside the Layout: admin (install token) → network &
 * hub → ACME → first Master → done. Each step performs its own call on Next (unlike DomainNew,
 * nothing is batched at the end) and explains the model as it goes. Same double-click guard
 * as the other wizards: distinct button keys + useStepSettle.
 */
export default function SetupWizard() {
  const { t } = useTranslation(['setup', 'common']);
  const navigate = useNavigate();
  const status = useSetupStatus();
  const markDone = useMarkSetupDone();
  const { isAuthenticated, isLoading: authLoading, user, login, checkAuth } = useAuthStore();
  const [values, setValues] = useState<SetupValues>(SETUP_INITIAL);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [masterName, setMasterName] = useState<string | null>(null);
  const [skipped, setSkipped] = useState({ network: false, acme: false });
  const current: SetupStepKey = SETUP_STEPS[step];
  const { settling, isSettling } = useStepSettle(current);

  // Resume: decided ONCE, when the session is first known. Signed in already (Keycloak return,
  // reload after the admin step) → the admin step is behind us. Later auth changes (the admin
  // just created) must not move the wizard: the step actions do that themselves.
  const resumed = useRef(false);
  // Set while finish() runs: it chooses the destination itself, the "setup complete → /" redirect must not race it.
  const finishing = useRef(false);
  useEffect(() => {
    if (authLoading || resumed.current) return;
    resumed.current = true;
    if (isAuthenticated) setStep((s) => Math.max(s, 1));
  }, [authLoading, isAuthenticated]);

  const { data: settings } = useQuery<AppSettings>({
    queryKey: ['app-settings'], enabled: isAuthenticated,
    queryFn: () => settingsApi.getSettings().then((r: AxiosResponse) => r.data),
  });
  useEffect(() => {
    if (!settings) return;
    setValues((v) => ({
      ...v,
      network: { metricsScrapeHost: settings.metricsScrapeHost ?? '', localDnsTargetIp: settings.localDnsTargetIp ?? '', lanRanges: (settings.lanRanges ?? []).join(', ') },
      acme: { acmeEmail: settings.acmeEmail ?? '', acmeServer: settings.acmeServer === ACME_STAGING ? 'staging' : 'production' },
    }));
  }, [settings]);

  // Leave only when the wizard is marked complete, or when this visitor cannot run it.
  if (status.isSuccess) {
    if (status.data.setupCompleted) return finishing.current ? null : <Navigate to="/" replace />;
    if (!status.data.needsSetup && !authLoading && !isAuthenticated) return <Navigate to="/login" replace />;
    if (!status.data.needsSetup && isAuthenticated && user?.role !== 'ADMIN') return <Navigate to="/" replace />;
  }

  const patch = <K extends keyof SetupValues>(key: K) => (p: Partial<SetupValues[K]>) => setValues((v) => ({ ...v, [key]: { ...v[key], ...p } }));
  const fail = (message: string) => { setError(message); setBusy(false); };
  // Target-based (never s + 1): a re-render triggered meanwhile by the auth store cannot skip a step.
  const advance = () => { const target = Math.min(step + 1, SETUP_STEPS.length - 1); setError(null); setBusy(false); setStep((s) => Math.max(s, target)); };

  const runClaim = async () => {
    if (!values.admin.token) return fail(t('setup:admin.errors.tokenRequired'));
    try {
      await setupApi.claim(values.admin.token);
      await checkAuth();
      setValues((v) => ({ ...v, admin: { ...v.admin, token: '' } }));
      advance();
    } catch (e: unknown) {
      const r = (e as { response?: { status?: number; data?: { code?: string } } }).response;
      const code = r?.status === 429 ? 'RATE_LIMITED' : r?.data?.code ?? '';
      fail(['RATE_LIMITED', 'INVALID_TOKEN', 'NOT_CLAIMABLE', 'ADMIN_EXISTS', 'SETUP_DONE'].includes(code) ? t(`setup:admin.errors.${code}`) : getApiErrorMessage(e, t('setup:admin.errors.generic')));
    }
  };
  const runAdmin = async () => {
    if (status.data?.claim) return runClaim();
    const a = values.admin;
    if (!a.email.trim() || !a.name.trim()) return fail(t('setup:admin.errors.required'));
    if (a.password !== a.confirm) return fail(t('setup:admin.errors.mismatch'));
    const problem = passwordProblem(a.password);
    if (problem) return fail(t(`setup:admin.errors.${problem}`));
    if (!a.token) return fail(t('setup:admin.errors.tokenRequired'));
    try {
      await setupApi.createAdmin({ email: a.email.trim(), name: a.name.trim(), password: a.password, token: a.token });
      await checkAuth();
      setValues((v) => ({ ...v, admin: { ...v.admin, password: '', confirm: '', token: '' } }));
      advance();
    } catch (e: unknown) {
      const r = (e as { response?: { status?: number; data?: { code?: string } } }).response;
      const code = r?.status === 429 ? 'RATE_LIMITED' : r?.data?.code ?? '';
      fail(code === 'RATE_LIMITED' || ADMIN_ERROR_CODES.has(code) ? t(`setup:admin.errors.${code}`) : getApiErrorMessage(e, t('setup:admin.errors.generic')));
    }
  };
  const runNetwork = async () => {
    const n = values.network;
    const lanRanges = parseLanRanges(n.lanRanges);
    try {
      await settingsApi.updateSettings({ metricsScrapeHost: n.metricsScrapeHost.trim() || null, localDnsTargetIp: n.localDnsTargetIp.trim() || null, ...(lanRanges.length ? { lanRanges } : {}) });
      advance();
    } catch (e: unknown) { fail(getApiErrorMessage(e, t('setup:common.saveFailed'))); }
  };
  const runAcme = async () => {
    const a = values.acme;
    if (!a.acmeEmail.trim()) return fail(t('setup:acme.errors.emailRequired'));
    try {
      await settingsApi.updateSettings({ acmeEmail: a.acmeEmail.trim(), acmeServer: a.acmeServer === 'staging' ? ACME_STAGING : ACME_PRODUCTION });
      advance();
    } catch (e: unknown) { fail(getApiErrorMessage(e, t('setup:common.saveFailed'))); }
  };
  const runMaster = async () => {
    const m = values.master;
    if (!INSTANCE_NAME_RE.test(m.name.trim())) return fail(t('setup:master.errors.nameInvalid'));
    const httpPort = Number(m.httpPort), httpsPort = Number(m.httpsPort);
    if (!(httpPort >= 1 && httpPort <= 65535 && httpsPort >= 1 && httpsPort <= 65535) || httpPort === httpsPort) return fail(t('setup:master.errors.ports'));
    try {
      await traefikApi.createInstance({ name: m.name.trim(), role: 'MASTER', parentId: null, httpPort, httpsPort, dockerEnabled: false });
      setMasterName(m.name.trim());
      advance();
    } catch (e: unknown) { fail(getApiErrorMessage(e, t('setup:master.errors.createFailed'))); }
  };
  const finish = async (target: string) => {
    try {
      await setupApi.complete();
      finishing.current = true;
      markDone();
      toast.success(t('setup:done.completed'));
      navigate(target);
    } catch (e: unknown) { fail(getApiErrorMessage(e, t('setup:common.saveFailed'))); }
  };

  const actions: Record<SetupStepKey, () => Promise<void>> = { admin: runAdmin, network: runNetwork, acme: runAcme, master: runMaster, done: () => finish('/') };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (busy || isSettling()) return; // the click that opened this step must not trigger its action
    setBusy(true);
    void actions[current]();
  };
  const skip = () => {
    if (isSettling()) return;
    setSkipped((s) => ({ ...s, [current]: true }));
    advance();
  };

  if (status.isPending || authLoading) return <div className="min-h-screen flex items-center justify-center bg-surface-primary" role="status"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-500" /></div>;
  const auth = status.data?.auth ?? { keycloak: false, local: true };
  const content: Record<SetupStepKey, ReactElement> = {
    admin: <StepAdmin values={values.admin} onChange={patch('admin')} error={error} auth={auth} onKeycloakLogin={login} claimEmail={status.data?.claim?.email ?? null} />,
    network: <StepNetwork values={values.network} onChange={patch('network')} error={error} />,
    acme: <StepAcme values={values.acme} onChange={patch('acme')} error={error} />,
    master: <StepMaster values={values.master} onChange={patch('master')} error={error} />,
    done: <StepDone masterName={masterName} skipped={skipped} onGo={(target) => { if (!busy && !isSettling()) { setBusy(true); void finish(target); } }} />,
  };
  const skippable = current === 'network' || current === 'acme';
  const keycloakOnlyAdmin = current === 'admin' && !auth.local && !status.data?.claim;

  return (
    <div className="min-h-screen bg-surface-primary p-4 sm:p-8">
      <div className="max-w-3xl mx-auto">
        <NewPageHeader title={t('setup:title')} description={t('setup:description')} icon={RocketLaunchIcon} crumbs={[{ label: 'CentralDispatch' }, { label: t('setup:breadcrumb') }]} />
        <form onSubmit={onSubmit} noValidate className="bg-surface-secondary rounded-xl border border-border">
          <section className="p-8 border-b border-border">
            <Stepper steps={SETUP_STEPS.map((k) => t(`setup:steps.${k}`))} current={step} />
            {content[current]}
          </section>
          <div className="p-6 flex justify-between gap-3">
            <div>{skippable && <button type="button" onClick={skip} disabled={busy} className="px-4 py-2 text-content-secondary hover:text-content-primary disabled:opacity-50">{t('setup:common.later')}</button>}</div>
            <div className="flex gap-3">
              {current === 'done' && (
                <button key="first-domain" type="button" disabled={busy || settling} onClick={() => { if (!isSettling()) { setBusy(true); void finish('/domains/new'); } }} className="px-4 py-2 bg-surface-tertiary hover:bg-surface-primary border border-border-secondary rounded-lg text-content-primary disabled:opacity-50">{t('setup:done.firstDomain')}</button>
              )}
              {!keycloakOnlyAdmin && (
                <button key={current} type="submit" disabled={busy || settling} className="px-6 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white disabled:opacity-50">
                  {busy ? t('common:saving') : t(current === 'admin' && status.data?.claim ? 'setup:actions.claim' : `setup:actions.${current}`)}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
