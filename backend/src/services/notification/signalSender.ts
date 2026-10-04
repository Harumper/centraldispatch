// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// Signal Sender
// Sends notifications via Signal (signal-cli-rest-api)
// ===========================================

import axios from 'axios';
import { assertPublicWebhookUrl } from '../ssrfGuard.js';

interface SignalChannel {
  signalApiUrl?: string;
  signalSenderNumber?: string;
  signalRecipients: string[];
}

interface SignalSendResult {
  recipient: string;
  success: boolean;
  error?: string;
}

async function sendSignal(channel: SignalChannel, subject: string, message: string): Promise<SignalSendResult[]> {
  if (!channel.signalApiUrl || !channel.signalSenderNumber) {
    throw new Error('Signal API URL or sender number not configured');
  }

  const fullMessage: string = `\u{1F4E2} ${subject}\n\n${message}`;
  const results: SignalSendResult[] = [];

  for (const recipient of channel.signalRecipients) {
    try {
      // signal-cli-rest-api endpoint (guarded: an admin typo must never hit loopback/metadata)
      await assertPublicWebhookUrl(channel.signalApiUrl, 'Signal API URL');
      await axios.post(`${channel.signalApiUrl}/v2/send`, {
        number: channel.signalSenderNumber,
        recipients: [recipient],
        message: fullMessage
      });
      results.push({ recipient, success: true });
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      results.push({ recipient, success: false, error: errorMessage });
    }
  }

  return results;
}

export { sendSignal };
