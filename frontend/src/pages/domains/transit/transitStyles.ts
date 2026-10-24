// SPDX-License-Identifier: AGPL-3.0-or-later
/** Vue transit TLS — how each segment state LOOKS (glyph, pill colours, the edge's stroke); the meaning lives in transitPath. */
import type { SegmentState } from '../../../lib/transitPath';

export const SEGMENT_STATES: readonly SegmentState[] = ['verified', 'unverified', 'unverifiable', 'clear', 'passthrough', 'tunnel'];

/** Theme tokens (readable dark AND light); the VPN tunnel has its own category tokens (cat-tunnel, index.css). */
export const STATE_LOOK: Record<SegmentState, { glyph: string; cls: string }> = {
  verified: { glyph: '🔒✔', cls: 'bg-success-bg text-success border-success-border' },
  unverified: { glyph: '🔒⚠', cls: 'bg-warning-bg text-warning border-warning-border' },
  unverifiable: { glyph: '🔒❓', cls: 'bg-cat-orange-badge text-cat-orange border-cat-orange-border' },
  clear: { glyph: '🔓', cls: 'bg-danger-bg text-danger border-danger-border' },
  passthrough: { glyph: '⇢', cls: 'bg-accent-bg text-accent border-accent-border' }, // cyan as before: info turned blue, the tunnel's colour
  tunnel: { glyph: '🛡', cls: 'bg-cat-tunnel-badge text-cat-tunnel border-cat-tunnel-line' },
};

/** The edge's colour IS the state (encrypted / verified or not); clear is also dashed (not by colour alone). */
export const STATE_STROKE: Record<SegmentState, { stroke: string; dash?: string }> = {
  verified: { stroke: 'var(--color-success)' },
  unverified: { stroke: 'var(--color-warning)' },
  unverifiable: { stroke: 'var(--color-cat-orange)' },
  clear: { stroke: 'var(--color-danger)', dash: '6 4' },
  passthrough: { stroke: 'var(--color-accent)' },
  tunnel: { stroke: 'var(--color-cat-tunnel)' },
};

/** The pill ON the edge: a solid surface (never see-through over a crossing line), the state's border and text (tokens). */
export const PILL_LOOK: Record<SegmentState, string> = {
  verified: 'border-success text-success',
  unverified: 'border-warning text-warning',
  unverifiable: 'border-cat-orange text-cat-orange',
  clear: 'border-danger text-danger',
  passthrough: 'border-accent text-accent',
  tunnel: 'border-cat-tunnel-line text-cat-tunnel',
};

/** A segment of the axis B hole: ringed so it shows at a glance. */
export const GAP_CLS = 'ring-2 ring-offset-1 ring-offset-surface-secondary ring-warning';
