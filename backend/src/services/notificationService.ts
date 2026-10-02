// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// Notification Service (Facade)
// Re-exports all notification functionality from submodules
// ===========================================

// Core dispatch functions
export { sendToChannel, notify, testChannel } from './notification/channelDispatcher.js';

// Channel management helpers
export { getAvailableEvents, encryptChannelData } from './notification/channelHelpers.js';

// Crypto helpers
export { encrypt, decrypt } from './notification/cryptoHelpers.js';

// Convenience event notifiers
export {
  notifyContainerUpdateAvailable,
  notifyContainerUpdated,
  notifyContainerStopped,
  notifyContainerStarted,
  notifyCertificateExpiring,
  notifyCertificateRenewed,
  notifyCertificateRenewalFailed,
  notifyBackupCompleted,
  notifyBackupFailed,
  notifyServiceUnhealthy,
  notifyServiceRecovered,
  notifySystemError,
  notifyLocalDnsBlockerMissing,
  notifyLocalDnsLeak,
  notifyLocalDnsDown,
  notifyCertificateDefaultServed
} from './notification/eventNotifiers.js';
