// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// Notification Service Shared Types
// ===========================================

export interface SendResult {
  success: boolean;
  error?: string;
  recipient?: string;
}

export interface ChannelSendResult {
  success: boolean;
  results?: SendResult[];
  skipped?: boolean;
  reason?: string;
  error?: string;
}

export interface NotifyResult {
  sent: number;
  total?: number;
  results: Array<{
    channelId: string;
    channelName: string;
    channelType: string;
    [key: string]: unknown;
  }>;
}

export interface NotificationEvent {
  value: string;
  label: string;
  category: string;
}
