// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// Discord Sender
// Sends notifications via Discord webhook
// ===========================================

import axios from 'axios';
import { assertPublicWebhookUrl } from '../ssrfGuard.js';
import { decrypt } from './cryptoHelpers.js';

interface DiscordChannel {
  discordWebhookUrl?: string | null;
  discordUsername?: string;
  discordAvatarUrl?: string;
}

interface DiscordEmbed {
  title: string;
  description: string;
  color: number;
  timestamp: string;
  footer: {
    text: string;
  };
}

interface DiscordSendResult {
  recipient: string;
  success: boolean;
  error?: string;
}

async function sendDiscord(channel: DiscordChannel, subject: string, message: string): Promise<DiscordSendResult[]> {
  const webhookUrl: string | null = decrypt(channel.discordWebhookUrl);
  if (!webhookUrl) {
    throw new Error('Discord webhook URL not configured');
  }

  const embed: DiscordEmbed = {
    title: subject,
    description: message.substring(0, 4096), // Discord limit
    color: getColorForSubject(subject),
    timestamp: new Date().toISOString(),
    footer: {
      text: 'Traefik Manager'
    }
  };

  try {
    await assertPublicWebhookUrl(webhookUrl, 'Discord webhook');
    await axios.post(webhookUrl, {
      username: channel.discordUsername || 'Traefik Manager',
      avatar_url: channel.discordAvatarUrl || undefined,
      embeds: [embed]
    });
    return [{ recipient: 'discord-webhook', success: true }];
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return [{ recipient: 'discord-webhook', success: false, error: errorMessage }];
  }
}

function getColorForSubject(subject: string): number {
  const lowerSubject: string = subject.toLowerCase();
  if (lowerSubject.includes('error') || lowerSubject.includes('failed') || lowerSubject.includes('unhealthy')) {
    return 0xe94560; // Red
  }
  if (lowerSubject.includes('warning') || lowerSubject.includes('expiring')) {
    return 0xf39c12; // Orange
  }
  if (lowerSubject.includes('success') || lowerSubject.includes('completed') || lowerSubject.includes('renewed') || lowerSubject.includes('recovered')) {
    return 0x27ae60; // Green
  }
  if (lowerSubject.includes('available') || lowerSubject.includes('update')) {
    return 0x3498db; // Blue
  }
  return 0x9b59b6; // Purple (default)
}

export { sendDiscord };
