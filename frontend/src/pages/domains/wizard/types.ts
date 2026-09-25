import type { DomainFormData } from '../GeneralTab';
import type { DynHostProvider } from '../../../types/models';

/** GET /domains/check-delegation */
export interface DelegationCheckResult {
  name: string;
  local: boolean;
  hubZone: string | null;
  managedByHub: boolean;
  expectedCname: string | null;
  foundCname: string | null;
  delegated: boolean;
  nameservers: string[];
  warning: string | null;
}

export type ChallengeStatus = 'idle' | 'delegated' | 'managed' | 'missing' | 'no-hub' | 'error';

export interface DynHostDraft {
  provider: DynHostProvider;
  hostname: string;
  username: string;
  checkInterval: number | string;
  enabled: boolean;
}

export interface DomainWizardValues {
  /** Exactly the legacy DomainFormData: the POST /domains payload is derived from it alone. */
  domain: DomainFormData;
  options: { setupLocalDns: boolean; wantDynHost: boolean; ovhCredentialId: string };
  dynhost: DynHostDraft;
  /** Kept top-level so useFormDraft can strip it from sessionStorage. */
  dynhostPassword: string;
  challenge: { result: DelegationCheckResult | null; acknowledged: boolean };
}

export type StepKey = 'domain' | 'routing' | 'challenge' | 'dynhost' | 'summary';

export function challengeStatus(c: DomainWizardValues['challenge']): ChallengeStatus {
  const r = c.result;
  if (!r) return 'idle';
  if (r.managedByHub) return 'managed';
  if (r.delegated) return 'delegated';
  if (!r.hubZone) return 'no-hub';
  if (r.warning && r.foundCname === null && r.nameservers.length === 0) return 'error';
  return 'missing';
}
