// SPDX-License-Identifier: AGPL-3.0-or-later
/** The shortest path to "ready to create a domain"; everything else is configured afterwards in Settings. */
export type SetupStepKey = 'admin' | 'acme' | 'master' | 'done';
export const SETUP_STEPS: SetupStepKey[] = ['admin', 'acme', 'master', 'done'];

export interface SetupValues {
  admin: { email: string; name: string; password: string; confirm: string; token: string };
  acme: { acmeEmail: string; acmeServer: 'production' | 'staging' };
  master: { name: string; httpPort: string; httpsPort: string; startNow: boolean };
}

export const SETUP_INITIAL: SetupValues = {
  admin: { email: '', name: '', password: '', confirm: '', token: '' },
  acme: { acmeEmail: '', acmeServer: 'production' },
  master: { name: 'master', httpPort: '80', httpsPort: '443', startNow: true },
};

/** Master created by this wizard (or found on resume): going back must never create a second one. */
export interface CreatedMaster { id: string; name: string }
/** Outcome of the optional "start the Master now" (deploy route). */
export type StartResult = { state: 'started' } | { state: 'failed'; message: string } | { state: 'notRequested' };

export const INSTANCE_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;

export const INPUT_CLASS = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';

export interface StepProps<K extends keyof SetupValues> {
  values: SetupValues[K];
  onChange: (patch: Partial<SetupValues[K]>) => void;
  error?: string | null;
}
