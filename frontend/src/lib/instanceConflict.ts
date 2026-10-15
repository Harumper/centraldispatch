// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 1 lots 2 / 2-bis — the instance update refuses (409) what would silently break a Dispatcher
 * termination: a WAF enabled over it, or a role / parent change. Translated, naming the domains; null for
 * any other error (the caller falls back to its generic message).
 */
import type { TFunction } from 'i18next';

interface ConflictBody { code?: string; domains?: Array<string | { name: string }> }

export function instanceConflictMessage(e: unknown, t: TFunction): string | null {
  const data = (e as { response?: { data?: ConflictBody } } | null)?.response?.data;
  const domains = (data?.domains ?? []).map((d) => (typeof d === 'string' ? d : d.name)).join(', ');
  if (data?.code === 'WAF_TERMINATION_CONFLICT') return t('containers:waf.terminationConflict', { domains });
  if (data?.code === 'DISPATCHER_ROLE_TERMINATION_CONFLICT') return t('containers:form.roleTerminationConflict', { domains });
  return null;
}
