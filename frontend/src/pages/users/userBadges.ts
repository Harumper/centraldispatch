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

// Tints finishing: SUBTLE badges (soft fill + coloured text, AA in every theme) — a role is a category (cat-*), a status a
// status token; the label always says it (never the colour alone). Solid fills are for buttons only.
export const ROLE_BADGES: Record<UserRole, BadgeConfig> = {
  ADMIN: { label: 'users:badges.admin', color: 'badge-cat-red', icon: KeyIcon },
  OPERATOR: { label: 'users:badges.operator', color: 'badge-cat-yellow', icon: WrenchScrewdriverIcon },
  VIEWER: { label: 'users:badges.viewer', color: 'badge-cat-blue', icon: EyeIcon },
  // Delegation: a client confined to its granted containers
  CLIENT: { label: 'users:badges.client', color: 'badge-cat-purple', icon: BuildingStorefrontIcon },
};

export const STATUS_BADGES: Record<UserStatus, BadgeConfig> = {
  ACTIVE: { label: 'users:badges.active', color: 'badge-success', icon: CheckCircleIcon },
  INACTIVE: { label: 'users:badges.inactive', color: 'badge-neutral', icon: XCircleIcon },
  PENDING: { label: 'users:badges.pending', color: 'badge-warning', icon: ClockIcon },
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
