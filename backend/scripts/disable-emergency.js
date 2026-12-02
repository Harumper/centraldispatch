#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Disable Emergency Access
 * Usage: docker exec -it traefik-manager-api node scripts/disable-emergency.js
 */
import { disableEmergencyAccess } from '../dist/services/emergencyAccess.js';

async function main() {
  try {
    await disableEmergencyAccess();
    console.log('✓ Emergency access DISABLED');
  } catch (e) { console.error('ERROR:', e.message); process.exit(1); }
  process.exit(0);
}
main();
