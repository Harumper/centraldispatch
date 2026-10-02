// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  KeyIcon, EyeIcon, WrenchScrewdriverIcon, CheckCircleIcon, XCircleIcon, ClockIcon,
} from '@heroicons/react/24/outline';
import type { ComponentType } from 'react';
import type { UserRole, UserStatus } from '../../types/models';

export interface BadgeConfig {
  label: string;
  color: string;
  icon: ComponentType<{ className?: string }>;
}

export const ROLE_BADGES: Record<UserRole, BadgeConfig> = {
  ADMIN: { label: 'Admin', color: 'bg-red-600 text-content-primary', icon: KeyIcon },
  OPERATOR: { label: 'Operator', color: 'bg-yellow-600 text-content-primary', icon: WrenchScrewdriverIcon },
  VIEWER: { label: 'Viewer', color: 'bg-blue-600 text-content-primary', icon: EyeIcon },
};

export const STATUS_BADGES: Record<UserStatus, BadgeConfig> = {
  ACTIVE: { label: 'Active', color: 'bg-green-600 text-content-primary', icon: CheckCircleIcon },
  INACTIVE: { label: 'Inactive', color: 'bg-gray-600 text-content-primary', icon: XCircleIcon },
  PENDING: { label: 'Pending', color: 'bg-orange-600 text-content-primary', icon: ClockIcon },
};
