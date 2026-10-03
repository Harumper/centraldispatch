// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { setupApi, settingsApi, traefikApi } from '../../services/api';
import { getApiErrorMessage } from '../../lib/apiError';
import { ACME_PRODUCTION, ACME_STAGING } from '../../lib/acmeServer';
import { passwordProblem } from '../../lib/passwordStrength';
import { useTourStore } from '../../onboarding/tourStore';
import { takenHostPorts, type HostPortUse } from '../../lib/hostPorts';
import { INSTANCE_NAME_RE, type CreatedMaster, type SetupValues, type StartResult } from './setupTypes';

/** Fresh lookup of the host ports already in use; a failed lookup never blocks (the deploy re-checks). */
async function hostPortsTaken(ports: number[]): Promise<HostPortUse[]> {
  try { return takenHostPorts(((await traefikApi.getHostPorts()).data as { ports: HostPortUse[] }).ports, ports); } catch { return []; }
}

const ADMIN_ERROR_CODES = new Set(['INVALID_TOKEN', 'WEAK_PASSWORD', 'ADMIN_EXISTS', 'EMAIL_TAKEN', 'SETUP_DONE', 'LOCAL_AUTH_DISABLED', 'NOT_CLAIMABLE', 'RATE_LIMITED']);

interface Deps {
  values: SetupValues;
  setValues: (fn: (v: SetupValues) => SetupValues) => void;
  claimEmail: string | null;
  createdMaster: CreatedMaster | null;
  setCreatedMaster: (m: CreatedMaster) => void;
  setStartResult: (r: StartResult) => void;
  checkAuth: () => Promise<void>;
  markDone: () => void;
  finishing: { current: boolean };
  advance: () => void;
  fail: (message: string) => void;
}

/** The call each step performs on "Next" (every step saves immediately, so going back is safe). */
export function useSetupActions(d: Deps) {
  const { t } = useTranslation(['setup']);
  const navigate = useNavigate();
  const apiCode = (e: unknown) => {
    const r = (e as { response?: { status?: number; data?: { code?: string } } }).response;
    return r?.status === 429 ? 'RATE_LIMITED' : r?.data?.code ?? '';
  };
  const adminFailure = (e: unknown) => { const code = apiCode(e); d.fail(ADMIN_ERROR_CODES.has(code) ? t(`setup:admin.errors.${code}`) : getApiErrorMessage(e, t('setup:admin.errors.generic'))); };
  // The ACME contact defaults to the administrator's address (editable on the next step).
  const prefillAcme = (email: string) => d.setValues((v) => ({ ...v, admin: { ...v.admin, password: '', confirm: '', token: '' }, acme: { ...v.acme, acmeEmail: v.acme.acmeEmail || email } }));

  const admin = async () => {
    const a = d.values.admin;
    if (d.claimEmail) {
      if (!a.token) return d.fail(t('setup:admin.errors.tokenRequired'));
      try { await setupApi.claim(a.token); await d.checkAuth(); prefillAcme(d.claimEmail); d.advance(); } catch (e) { adminFailure(e); }
      return;
    }
    if (!a.email.trim() || !a.name.trim()) return d.fail(t('setup:admin.errors.required'));
    if (a.password !== a.confirm) return d.fail(t('setup:admin.errors.mismatch'));
    const problem = passwordProblem(a.password);
    if (problem) return d.fail(t(`setup:admin.errors.${problem}`));
    if (!a.token) return d.fail(t('setup:admin.errors.tokenRequired'));
    try {
      await setupApi.createAdmin({ email: a.email.trim(), name: a.name.trim(), password: a.password, token: a.token });
      await d.checkAuth();
      prefillAcme(a.email.trim().toLowerCase());
      d.advance();
    } catch (e) { adminFailure(e); }
  };

  // Mandatory: without an ACME email no Let's Encrypt resolver is generated and HTTPS silently fails.
  const acme = async () => {
    const a = d.values.acme;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.acmeEmail.trim())) return d.fail(t('setup:acme.errors.emailRequired'));
    try {
      await settingsApi.updateSettings({ acmeEmail: a.acmeEmail.trim(), acmeServer: a.acmeServer === 'staging' ? ACME_STAGING : ACME_PRODUCTION });
      d.advance();
    } catch (e) { d.fail(getApiErrorMessage(e, t('setup:common.saveFailed'))); }
  };

  const master = async () => {
    if (d.createdMaster) return d.advance(); // came back to this step: the Master already exists
    const m = d.values.master;
    if (!INSTANCE_NAME_RE.test(m.name.trim())) return d.fail(t('setup:master.errors.nameInvalid'));
    const httpPort = Number(m.httpPort), httpsPort = Number(m.httpsPort);
    if (!(httpPort >= 1 && httpPort <= 65535 && httpsPort >= 1 && httpsPort <= 65535) || httpPort === httpsPort) return d.fail(t('setup:master.errors.ports'));
    // Starting now on a port another container holds would fail: say so before creating anything.
    if (m.startNow) {
      const taken = await hostPortsTaken([httpPort, httpsPort]);
      if (taken.length > 0) return d.fail(t('setup:master.errors.portsTaken', { ports: taken.map((p) => p.port).join(', '), owners: [...new Set(taken.map((p) => p.instance ?? p.container))].join(', ') }));
    }
    let id: string;
    try {
      const r = await traefikApi.createInstance({ name: m.name.trim(), role: 'MASTER', parentId: null, httpPort, httpsPort, dockerEnabled: false });
      id = (r.data as { id: string }).id;
      d.setCreatedMaster({ id, name: m.name.trim() });
    } catch (e) { return d.fail(getApiErrorMessage(e, t('setup:master.errors.createFailed'))); }
    // Optional start: a failed deploy never blocks the setup, the final step says what to do.
    if (!m.startNow) d.setStartResult({ state: 'notRequested' });
    else {
      try { await traefikApi.deploy(id); d.setStartResult({ state: 'started' }); }
      catch (e) { d.setStartResult({ state: 'failed', message: getApiErrorMessage(e, t('setup:master.errors.startFailed')) }); }
    }
    d.advance();
  };

  /** Completes the setup, then goes to `target`; `tour` starts the guided tour on the real interface. */
  const finish = async (target: string, tour = false) => {
    try {
      await setupApi.complete();
      d.finishing.current = true;
      d.markDone();
      toast.success(t('setup:done.completed'));
      if (tour) useTourStore.getState().start();
      navigate(target);
    } catch (e) { d.fail(getApiErrorMessage(e, t('setup:common.saveFailed'))); }
  };

  return { admin, acme, master, finish };
}
