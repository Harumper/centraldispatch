// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef, useState, type FormEvent, type ReactElement } from 'react';
import { Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { RocketLaunchIcon } from '@heroicons/react/24/outline';
import type { AxiosResponse } from 'axios';
import { settingsApi, traefikApi } from '../../services/api';
import { ACME_STAGING } from '../../lib/acmeServer';
import { useAuthStore } from '../../stores/authStore';
import { useSetupStatus, useMarkSetupDone } from '../../hooks/useSetupStatus';
import { useStepSettle } from '../../hooks/useStepSettle';
import NewPageHeader from '../../components/NewPageHeader';
import Stepper from '../../components/Stepper';
import type { AppSettings, TraefikInstance } from '../../types/models';
import StepAdmin from './StepAdmin';
import StepAcme from './StepAcme';
import StepMaster from './StepMaster';
import StepDone from './StepDone';
import { useSetupActions } from './useSetupActions';
import { SETUP_INITIAL, SETUP_STEPS, type CreatedMaster, type SetupStepKey, type SetupValues, type StartResult } from './setupTypes';

/**
 * First-run onboarding, full page and outside the Layout — the shortest path to "ready to
 * create a domain": admin (install token) → certificates (mandatory ACME email) → first Master
 * (optional start) → done. Each step saves on Next and prefills from the server, so the steps
 * after the admin can be revisited. Same double-click guard as the other wizards.
 */
export default function SetupWizard() {
  const { t } = useTranslation(['setup', 'common']);
  const status = useSetupStatus();
  const markDone = useMarkSetupDone();
  const { isAuthenticated, isLoading: authLoading, user, login, checkAuth } = useAuthStore();
  const [values, setValues] = useState<SetupValues>(SETUP_INITIAL);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdMaster, setCreatedMaster] = useState<CreatedMaster | null>(null);
  const [startResult, setStartResult] = useState<StartResult | null>(null);
  const current: SetupStepKey = SETUP_STEPS[step];
  const { settling, isSettling } = useStepSettle(current);

  // Resume, decided ONCE when the session is first known (Keycloak return, reload after the admin step).
  const resumed = useRef(false);
  // Set while finish() runs: it chooses the destination itself, the "setup complete → /" redirect must not race it.
  const finishing = useRef(false);
  useEffect(() => {
    if (authLoading || resumed.current) return;
    resumed.current = true;
    if (isAuthenticated) setStep((s) => Math.max(s, 1));
  }, [authLoading, isAuthenticated]);

  const { data: settings } = useQuery<AppSettings>({ queryKey: ['app-settings'], enabled: isAuthenticated, queryFn: () => settingsApi.getSettings().then((r: AxiosResponse) => r.data) });
  useEffect(() => {
    if (!settings) return;
    setValues((v) => ({ ...v, acme: { acmeEmail: settings.acmeEmail || v.acme.acmeEmail || user?.email || '', acmeServer: settings.acmeServer === ACME_STAGING ? 'staging' : 'production' } }));
  }, [settings]); // eslint-disable-line react-hooks/exhaustive-deps -- prefill once per settings load
  // Resume after a reload: a Master already created by this setup is reused, never duplicated.
  const { data: instances } = useQuery<TraefikInstance[]>({ queryKey: ['traefik-instances'], enabled: isAuthenticated, queryFn: () => traefikApi.getInstances().then((r: AxiosResponse) => r.data) });
  useEffect(() => {
    const existing = instances?.find((i) => i.role === 'MASTER');
    if (existing && !createdMaster) setCreatedMaster({ id: existing.id, name: existing.name });
  }, [instances, createdMaster]);

  const patch = <K extends keyof SetupValues>(key: K) => (p: Partial<SetupValues[K]>) => setValues((v) => ({ ...v, [key]: { ...v[key], ...p } }));
  const fail = (message: string) => { setError(message); setBusy(false); };
  // Target-based (never s + 1): a re-render triggered meanwhile by the auth store cannot skip a step.
  const advance = () => { const target = Math.min(step + 1, SETUP_STEPS.length - 1); setError(null); setBusy(false); setStep((s) => Math.max(s, target)); };
  // Back-navigation: any reached step after the admin one (the admin exists, it cannot be redone).
  const goTo = (i: number) => { if (i < 1 || i >= step || busy || isSettling()) return; setError(null); setStep(i); };
  const claimEmail = status.data?.claim?.email ?? null;
  const actions = useSetupActions({ values, setValues, claimEmail, createdMaster, setCreatedMaster, setStartResult, checkAuth, markDone, finishing, advance, fail });
  // Leave only when the wizard is marked complete, or when this visitor cannot run it.
  if (status.isSuccess) {
    if (status.data.setupCompleted) return finishing.current ? null : <Navigate to="/" replace />;
    if (!status.data.needsSetup && !authLoading && !isAuthenticated) return <Navigate to="/login" replace />;
    if (!status.data.needsSetup && isAuthenticated && user?.role !== 'ADMIN') return <Navigate to="/" replace />;
  }

  const run: Record<SetupStepKey, () => Promise<void>> = { admin: actions.admin, acme: actions.acme, master: actions.master, done: () => actions.finish('/') };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (busy || isSettling()) return; // the click that opened this step must not trigger its action
    setBusy(true);
    void run[current]();
  };
  const goFinal = (target: string, tour = false) => { if (!busy && !isSettling()) { setBusy(true); void actions.finish(target, tour); } };

  if (status.isPending || authLoading) return <div className="min-h-screen flex items-center justify-center bg-surface-primary" role="status"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-500" /></div>;
  const auth = status.data?.auth ?? { keycloak: false, local: true };
  const content: Record<SetupStepKey, ReactElement> = {
    admin: <StepAdmin values={values.admin} onChange={patch('admin')} error={error} auth={auth} onKeycloakLogin={login} claimEmail={claimEmail} />,
    acme: <StepAcme values={values.acme} onChange={patch('acme')} error={error} />,
    master: <StepMaster values={values.master} onChange={patch('master')} error={error} created={createdMaster} />,
    done: <StepDone master={createdMaster} startResult={startResult} error={error} onGo={goFinal} />,
  };
  const keycloakOnlyAdmin = current === 'admin' && !auth.local && !claimEmail;
  const label = current === 'admin' && claimEmail ? 'setup:actions.claim' : current === 'master' && createdMaster ? 'setup:actions.continue' : `setup:actions.${current}`;

  return (
    <div className="min-h-screen bg-surface-primary p-4 sm:p-8">
      <div className="max-w-3xl mx-auto">
        <NewPageHeader title={t('setup:title')} description={t('setup:description')} icon={RocketLaunchIcon} crumbs={[{ label: 'CentralDispatch' }, { label: t('setup:breadcrumb') }]} />
        <form onSubmit={onSubmit} noValidate className="bg-surface-secondary rounded-xl border border-border">
          <section className="p-8 border-b border-border">
            <Stepper steps={SETUP_STEPS.map((k) => t(`setup:steps.${k}`))} current={step} onSelect={goTo} />
            {content[current]}
          </section>
          <div className="p-6 flex justify-between gap-3">
            <div>{step > 1 && <button key="previous" type="button" onClick={() => goTo(step - 1)} disabled={busy} className="px-4 py-2 bg-surface-tertiary hover:bg-surface-tertiary/70 rounded-lg text-content-primary disabled:opacity-50">{t('setup:common.previous')}</button>}</div>
            <div className="flex gap-3">
              {current === 'done' && (
                <button key="explore" type="button" disabled={busy || settling} onClick={() => goFinal('/')} className="px-4 py-2 bg-surface-tertiary hover:bg-surface-primary border border-border-secondary rounded-lg text-content-primary disabled:opacity-50">{t('setup:done.exploreAlone')}</button>
              )}
              {current === 'done' ? (
                <button key="tour" type="button" disabled={busy || settling} onClick={() => goFinal('/', true)} className="px-6 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white disabled:opacity-50">{t('setup:done.takeTour')}</button>
              ) : !keycloakOnlyAdmin && (
                <button key={current} type="submit" disabled={busy || settling} className="px-6 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white disabled:opacity-50">
                  {busy ? t('common:saving') : t(label)}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
