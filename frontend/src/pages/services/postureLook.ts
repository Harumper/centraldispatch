// SPDX-License-Identifier: AGPL-3.0-or-later
/** Track 2 brique 1 — how a TLS posture head LOOKS and is named: the Transit view's glyphs, colours and labels. */
import { useTranslation } from 'react-i18next';
import { STATE_LOOK } from '../domains/transit/transitStyles';
import type { PostureHead } from '../../lib/servicePosture';

/** Label of a head (Transit labels for the six states, own labels for the neutral ones). */
export function usePostureLabel() {
  const { t } = useTranslation(['services', 'domains']);
  return (head: PostureHead) => (head === 'noRoute' || head === 'unknown' ? t(`services:posture.${head}`) : t(`domains:transit.states.${head}`));
}

export function postureLook(head: PostureHead): { glyph: string; cls: string } {
  return head === 'noRoute' || head === 'unknown' ? { glyph: '—', cls: 'badge-neutral border-transparent' } : STATE_LOOK[head];
}
