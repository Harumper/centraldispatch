// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  EnvelopeIcon,
  ChatBubbleLeftRightIcon,
  DevicePhoneMobileIcon,
} from '@heroicons/react/24/outline';
import type { ComponentType } from 'react';

export const channelTypeIcons: Record<string, ComponentType<{ className?: string }>> = {
  EMAIL: EnvelopeIcon,
  DISCORD: ChatBubbleLeftRightIcon,
  SIGNAL: DevicePhoneMobileIcon,
};

export const channelTypeColors: Record<string, string> = {
  EMAIL: 'text-cat-blue-accent bg-cat-blue-badge',
  DISCORD: 'text-cat-purple-accent bg-cat-purple-badge',
  SIGNAL: 'text-cat-green-accent bg-success-bg',
};

