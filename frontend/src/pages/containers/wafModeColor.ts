// SPDX-License-Identifier: AGPL-3.0-or-later
import type { WafMode } from '../../types/models';

export function getWafModeColor(mode: WafMode | string): string {
  switch (mode) {
    case 'BLOCK': return 'badge-danger';
    case 'DETECT': return 'bg-warning-bg text-warning';
    default: return 'badge-neutral';
  }
}
