// SPDX-License-Identifier: AGPL-3.0-or-later
/** Vue transit TLS, lot T2 — how each segment state LOOKS (glyph + colours); the meaning lives in transitPath. */
import type { SegmentState } from '../../../lib/transitPath';

export const SEGMENT_STATES: readonly SegmentState[] = ['verified', 'unverified', 'unverifiable', 'clear', 'passthrough', 'tunnel'];

export const STATE_LOOK: Record<SegmentState, { glyph: string; cls: string }> = {
  verified: { glyph: '🔒✔', cls: 'bg-green-500/15 text-green-300 border-green-500/40' },
  unverified: { glyph: '🔒⚠', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/50' },
  unverifiable: { glyph: '🔒❓', cls: 'bg-orange-500/15 text-orange-300 border-orange-500/50' },
  clear: { glyph: '🔓', cls: 'bg-red-500/15 text-red-300 border-red-500/40' },
  passthrough: { glyph: '⇢', cls: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40' },
  tunnel: { glyph: '🛡', cls: 'bg-blue-500/15 text-blue-300 border-blue-500/40' },
};

/** A segment of the axis B hole: ringed so it shows at a glance. */
export const GAP_CLS = 'ring-2 ring-offset-1 ring-offset-surface-secondary ring-amber-400';
