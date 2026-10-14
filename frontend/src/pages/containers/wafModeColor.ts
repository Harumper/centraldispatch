// SPDX-License-Identifier: AGPL-3.0-or-later
import type { WafMode } from '../../types/models';

export function getWafModeColor(mode: WafMode | string): string {
  switch (mode) {
    case 'BLOCK': return 'badge-danger';
    case 'DETECT': return 'bg-yellow-500/20 text-yellow-300';
    default: return 'badge-neutral';
  }
}
