// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// Email Sender
// Sends notifications via SMTP email
// ===========================================

import nodemailer from 'nodemailer';
import { decrypt } from './cryptoHelpers.js';

interface EmailChannel {
  smtpHost: string;
  smtpPort?: number;
  smtpSecure?: boolean;
  smtpUser?: string;
  smtpPass?: string | null;
  emailFrom?: string;
  emailTo: string[];
}

interface EmailSendResult {
  recipient: string;
  success: boolean;
  error?: string;
}

async function sendEmail(
  channel: EmailChannel,
  subject: string,
  message: string,
  htmlMessage: string | null = null
): Promise<EmailSendResult[]> {
  const transporter = nodemailer.createTransport({
    host: channel.smtpHost,
    port: channel.smtpPort || 587,
    secure: channel.smtpSecure || false,
    auth: channel.smtpUser ? {
      user: channel.smtpUser,
      pass: decrypt(channel.smtpPass) ?? undefined
    } : undefined
  });

  const results: EmailSendResult[] = [];

  for (const recipient of channel.emailTo) {
    try {
      await transporter.sendMail({
        from: channel.emailFrom || `"Traefik Manager" <noreply@traefik.local>`,
        to: recipient,
        subject: subject,
        text: message,
        html: htmlMessage || formatHtmlMessage(subject, message)
      });
      results.push({ recipient, success: true });
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      results.push({ recipient, success: false, error: errorMessage });
    }
  }

  return results;
}

/** V-fix: subject/message carry untrusted data (container names, backend errors, TXT values) — escape before HTML. */
function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function formatHtmlMessage(subject: string, message: string): string {
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #1a1a2e; color: #eee; padding: 20px; }
        .container { max-width: 600px; margin: 0 auto; background: #16213e; border-radius: 8px; padding: 24px; }
        .header { border-bottom: 1px solid #0f3460; padding-bottom: 16px; margin-bottom: 16px; }
        .title { color: #e94560; font-size: 20px; margin: 0; }
        .content { line-height: 1.6; white-space: pre-wrap; }
        .footer { margin-top: 24px; padding-top: 16px; border-top: 1px solid #0f3460; font-size: 12px; color: #888; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1 class="title">${escapeHtml(subject)}</h1>
        </div>
        <div class="content">${escapeHtml(message).replace(/\n/g, '<br>')}</div>
        <div class="footer">
          Sent by Traefik Manager
        </div>
      </div>
    </body>
    </html>
  `;
}

export { sendEmail, formatHtmlMessage, escapeHtml };
