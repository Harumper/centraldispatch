// SPDX-License-Identifier: AGPL-3.0-or-later
import type { WafMode } from '../../types/models';

export function getWafModeColor(mode: WafMode | string): string {
  switch (mode) {
    case 'BLOCK': return 'bg-red-500/20 text-red-300';
    case 'DETECT': return 'bg-yellow-500/20 text-yellow-300';
    default: return 'bg-gray-500/20 text-gray-300';
  }
}
