#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Enable Emergency Access (Break Glass)
 * Usage: docker exec -it traefik-manager-api node scripts/enable-emergency.js
 */
import { enableEmergencyAccess } from '../dist/services/emergencyAccess.js';

async function main() {
  try {
    const expiresAt = await enableEmergencyAccess();
    console.log('✓ Emergency access ENABLED');
    console.log(`  Expires: ${expiresAt.toISOString()}`);
    console.log('  Login: emergency@centraldispatch.local');
    console.log('  ⚠ All channels will be alerted on login.\n');
  } catch (e) { console.error('ERROR:', e.message); process.exit(1); }
  process.exit(0);
}
main();
