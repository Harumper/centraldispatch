// SPDX-License-Identifier: AGPL-3.0-or-later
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

/** GET /domains/check-blocker */
export interface BlockerCheckResult {
  name: string;
  label: string;
  parentZone: string;
  expectedTxt: string;
  txtPresent: boolean;
  txtValue: string | null;
  probeName: string;
  cascadeAuthoritative: 'nxdomain' | 'leaks' | 'error';
  cascadePublic: Array<{ resolver: string; result: 'nxdomain' | 'leaks' | 'error' }>;
  nameservers: string[];
  ok: boolean;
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
  /** localSuffixAcknowledged (S6): the user accepted that a pure local suffix gets no publicly trusted certificate. Optional: older drafts lack it. */
  options: { setupLocalDns: boolean; wantDynHost: boolean; dnsCredentialId: string; localSuffixAcknowledged?: boolean };
  dynhost: DynHostDraft;
  /** Kept top-level so useFormDraft can strip it from sessionStorage. */
  dynhostPassword: string;
  challenge: {
    result: DelegationCheckResult | null;
    acknowledged: boolean;
    /** Split-DNS TXT blocker (only when the internal DNS zone is requested on a public name). Optional: older drafts lack it. */
    blocker?: { result: BlockerCheckResult | null; acknowledged: boolean };
  };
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
