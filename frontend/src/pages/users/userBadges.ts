// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  KeyIcon, EyeIcon, WrenchScrewdriverIcon, CheckCircleIcon, XCircleIcon, ClockIcon, BuildingStorefrontIcon,
} from '@heroicons/react/24/outline';
import type { ComponentType } from 'react';
import type { UserRole, UserStatus } from '../../types/models';

export interface BadgeConfig {
  /** i18n key, translated at render time with t(label). */
  label: string;
  color: string;
  icon: ComponentType<{ className?: string }>;
}

export const ROLE_BADGES: Record<UserRole, BadgeConfig> = {
  ADMIN: { label: 'users:badges.admin', color: 'bg-red-600 text-content-primary', icon: KeyIcon },
  OPERATOR: { label: 'users:badges.operator', color: 'bg-yellow-600 text-content-primary', icon: WrenchScrewdriverIcon },
  VIEWER: { label: 'users:badges.viewer', color: 'bg-blue-600 text-content-primary', icon: EyeIcon },
  // Delegation: a client confined to its granted containers
  CLIENT: { label: 'users:badges.client', color: 'bg-purple-600 text-content-primary', icon: BuildingStorefrontIcon },
};

export const STATUS_BADGES: Record<UserStatus, BadgeConfig> = {
  ACTIVE: { label: 'users:badges.active', color: 'bg-green-600 text-content-primary', icon: CheckCircleIcon },
  INACTIVE: { label: 'users:badges.inactive', color: 'bg-gray-600 text-content-primary', icon: XCircleIcon },
  PENDING: { label: 'users:badges.pending', color: 'bg-orange-600 text-content-primary', icon: ClockIcon },
};

/** Locked out by the current login settings. */
export const NO_ACCESS_BADGE = 'badge-danger border border-danger-border';

/** Colour of the "how this user signs in" badge (derived authProvider). */
export const PROVIDER_BADGE: Record<NonNullable<import('../../types/models').User['authProvider']>, string> = {
  local: 'bg-accent-bg text-accent', // cyan as before: info turned blue, the sso badge's colour
  sso: 'badge-cat-blue',
  linked: 'bg-primary-500/20 text-link-hover',
  pending_sso: 'bg-warning-bg text-warning',
  none: 'badge-danger',
  emergency: 'badge-warning',
};
