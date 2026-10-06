// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Opt-in modules. The core only reads the flags; a disabled module's code is never
 * imported (see index.ts), so it costs nothing.
 */
export function isVpnEnabled(): boolean {
  return process.env.VPN_ENABLED === 'true';
}
