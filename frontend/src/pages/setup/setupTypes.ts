// SPDX-License-Identifier: AGPL-3.0-or-later
export type SetupStepKey = 'admin' | 'network' | 'acme' | 'master' | 'done';
export const SETUP_STEPS: SetupStepKey[] = ['admin', 'network', 'acme', 'master', 'done'];

export interface SetupValues {
  admin: { email: string; name: string; password: string; confirm: string; token: string };
  network: { metricsScrapeHost: string; localDnsTargetIp: string; lanRanges: string };
  acme: { acmeEmail: string; acmeServer: 'production' | 'staging' };
  master: { name: string; httpPort: string; httpsPort: string };
}

export const SETUP_INITIAL: SetupValues = {
  admin: { email: '', name: '', password: '', confirm: '', token: '' },
  network: { metricsScrapeHost: '', localDnsTargetIp: '', lanRanges: '' },
  acme: { acmeEmail: '', acmeServer: 'production' },
  master: { name: 'master', httpPort: '80', httpsPort: '443' },
};

export const INSTANCE_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;

/** "10.0.0.0/8, 192.168.0.0/16" or one per line → trimmed, de-duplicated list. */
export function parseLanRanges(raw: string): string[] {
  return Array.from(new Set(raw.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean)));
}

export const INPUT_CLASS = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';

export interface StepProps<K extends keyof SetupValues> {
  values: SetupValues[K];
  onChange: (patch: Partial<SetupValues[K]>) => void;
  error?: string | null;
}
