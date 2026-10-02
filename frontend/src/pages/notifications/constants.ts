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
  EMAIL: 'text-blue-400 bg-blue-500/20',
  DISCORD: 'text-purple-400 bg-purple-500/20',
  SIGNAL: 'text-green-400 bg-green-500/20',
};

