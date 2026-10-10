// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Opt-in modules — THE single entry point that decides whether a module is available.
 *
 * VPN (off-LAN machines and backends): everything gates on isVpnEnabled() — the route
 * mount in index.ts and the `features.vpn` capability that /api/setup/status hands to the
 * UI (the front reads it through ONE hook, frontend/src/hooks/useFeatures.ts). Turning
 * this into an edition/licence check one day means changing this function only.
 *
 * The core never imports module code: a disabled module is never loaded and costs nothing.
 * Off-LAN backends only add a nullable Backend.meshNodeId; with the module off, the core
 * keeps working on LAN backends exactly as before.
 */
export function isVpnEnabled(): boolean {
  return process.env.VPN_ENABLED === 'true';
}

/**
 * Delegation (per-container client accounts): gates the module mount AND the fail-closed
 * client gate (middleware/clientGate.ts) — off, a CLIENT account is refused everywhere.
 */
export function isDelegationEnabled(): boolean {
  return process.env.DELEGATION_ENABLED === 'true';
}

/** Backend cert agents (lot 6, ee/agent): the admin API and the agents' mTLS port. */
export function isAgentEnabled(): boolean {
  return process.env.AGENT_ENABLED === 'true';
}
