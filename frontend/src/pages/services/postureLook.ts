// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 1 — how a TLS posture head LOOKS and is named: the Transit view's glyphs, colours and labels.
 * Lot B — a badge stands ALONE (no legend beside it, unlike the Transit view): a clear hop that provably stays inside
 * (HTTP to a private host on the LAN) reads « clear (internal) » in a NEUTRAL tone; the danger red is kept for a real
 * exposure. STATE_LOOK (the Transit's edges and legend) is untouched.
 */
import { useTranslation } from 'react-i18next';
import { STATE_LOOK } from '../domains/transit/transitStyles';
import type { PostureEntry, PostureHead } from '../../lib/servicePosture';

const CLEAR_INTERNAL = { glyph: '🔓', cls: 'badge-neutral border-border-secondary' };
/** The head is a clear hop that stays inside. */
export const isClearInternal = (head: PostureHead, entry?: Pick<PostureEntry, 'clear'>) => head === 'clear' && entry?.clear === 'internal';
/** The probe said something about this entry: only an https hop to verify is MEASURED (a plain-HTTP hop is never « probed »). */
export const isMeasured = (e?: Pick<PostureEntry, 'measuredAt' | 'state'>) => !!e?.measuredAt && (e.state === 'verified' || e.state === 'unverifiable');

/** Label of a head (Transit labels for the six states, own labels for the neutral ones). */
export function usePostureLabel() {
  const { t } = useTranslation(['services', 'domains']);
  return (head: PostureHead, entry?: Pick<PostureEntry, 'clear'>) => (head === 'noRoute' || head === 'unknown' ? t(`services:posture.${head}`)
    : isClearInternal(head, entry) ? t('services:posture.clearInternal') : t(`domains:transit.states.${head}`));
}

export function postureLook(head: PostureHead, entry?: Pick<PostureEntry, 'clear'>): { glyph: string; cls: string } {
  if (head === 'noRoute' || head === 'unknown') return { glyph: '—', cls: 'badge-neutral border-transparent' };
  return isClearInternal(head, entry) ? CLEAR_INTERNAL : STATE_LOOK[head];
}
