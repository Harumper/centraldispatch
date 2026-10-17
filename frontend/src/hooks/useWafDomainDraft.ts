// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The draft of ONE domain's quick WAF settings (on/off, mode, level), shared by every surface that edits them (the
 * Domains tab, the WAF overview): a choice only changes the draft; `apply` sends ONE PUT /domains/:id/waf with what
 * changed → one hot reload. The server's guards are mirrored: not behind a Master (`eligible`), TLS ended at the
 * Dispatcher (`lockedOff`: it cannot be switched on).
 */
import { useEffect, useState } from 'react';
import { useDomainWafSave, type DomainWafPatch } from './useDomainWafSave';
import type { Domain, WafLevel, WafMode } from '../types';

export const LEVELS: WafLevel[] = ['LOW', 'MEDIUM', 'HIGH', 'PARANOID'];
export const LEVEL_KEY: Record<WafLevel, string> = { LOW: 'wafLevelLow', MEDIUM: 'wafLevelMedium', HIGH: 'wafLevelHigh', PARANOID: 'wafLevelParanoid' };
export interface WafDraft { on: boolean; mode: WafMode; level: WafLevel }

export function useWafDomainDraft(domain: Domain, instanceId: string, eligible: boolean, onDirtyChange?: (dirty: boolean) => void) {
  const save = useDomainWafSave(domain.id, instanceId);
  const base: WafDraft = { on: !!domain.wafEnabled, mode: domain.wafMode ?? 'DETECT', level: domain.wafLevel ?? 'LOW' };
  const [draft, setDraftState] = useState(base);
  useEffect(() => { setDraftState(base); }, [base.on, base.mode, base.level]); // eslint-disable-line react-hooks/exhaustive-deps -- reset to what the server now says
  const patch: DomainWafPatch = {};
  if (draft.on !== base.on) patch.wafEnabled = draft.on;
  if (draft.mode !== base.mode) patch.wafMode = draft.mode;
  if (draft.level !== base.level) patch.wafLevel = draft.level;
  const dirty = Object.keys(patch).length > 0;
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  const terminates = domain.tlsTermination === 'DISPATCHER' || domain.tlsTerminationActive === 'DISPATCHER';
  return {
    draft, dirty, pending: save.isPending, terminates,
    set: (p: Partial<WafDraft>) => setDraftState((d) => ({ ...d, ...p })),
    reset: () => setDraftState(base),
    apply: () => save.mutate(patch),
    /** The toggle cannot switch it on (guards); an on domain can always be switched off. */
    lockedOff: !eligible || (terminates && !base.on),
    settingsOff: !eligible || !draft.on || save.isPending,
    /** The guard reason to show next to the line, if any. */
    showTerminates: terminates && !base.on,
  };
}
