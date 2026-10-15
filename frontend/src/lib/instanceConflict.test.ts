// SPDX-License-Identifier: AGPL-3.0-or-later
/** Track 1 lots 2 / 2-bis: the 409s of the instance update are translated, naming the domains. */
import { describe, it, expect } from 'vitest';
import type { TFunction } from 'i18next';
import { instanceConflictMessage } from './instanceConflict';

const t = ((k: string, o?: Record<string, string>) => `${k}:${o?.domains ?? ''}`) as unknown as TFunction;
const err = (data: unknown) => ({ response: { data } });

describe('instanceConflictMessage', () => {
  it('role / parent change → the role message with the domain names', () => {
    expect(instanceConflictMessage(err({ code: 'DISPATCHER_ROLE_TERMINATION_CONFLICT', domains: [{ name: 'a.fr', reason: 'x' }, { name: 'b.fr', reason: 'y' }] }), t))
      .toBe('containers:form.roleTerminationConflict:a.fr, b.fr');
  });
  it('WAF over a terminating Dispatcher → the WAF message', () => {
    expect(instanceConflictMessage(err({ code: 'WAF_TERMINATION_CONFLICT', domains: ['a.fr'] }), t)).toBe('containers:waf.terminationConflict:a.fr');
  });
  it('any other error → null (generic message kept)', () => {
    expect(instanceConflictMessage(err({ error: 'boom' }), t)).toBeNull();
    expect(instanceConflictMessage(new Error('network'), t)).toBeNull();
  });
});
