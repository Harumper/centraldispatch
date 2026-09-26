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

export const eventCategories: Record<string, string[]> = {
  Container: ['CONTAINER_UPDATE_AVAILABLE', 'CONTAINER_UPDATED', 'CONTAINER_UPDATE_FAILED', 'CONTAINER_STOPPED', 'CONTAINER_STARTED'],
  Certificate: ['CERTIFICATE_EXPIRING', 'CERTIFICATE_RENEWED', 'CERTIFICATE_RENEWAL_FAILED'],
  Backup: ['BACKUP_COMPLETED', 'BACKUP_FAILED'],
  Health: ['SERVICE_UNHEALTHY', 'SERVICE_RECOVERED'],
  System: ['SYSTEM_ERROR'],
  'Local DNS': ['LOCAL_DNS_BLOCKER_MISSING', 'LOCAL_DNS_LEAK', 'LOCAL_DNS_DOWN'],
};
