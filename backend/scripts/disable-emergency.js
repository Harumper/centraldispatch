#!/usr/bin/env node
/**
 * Disable Emergency Access
 *
 * Usage:
 *   docker exec -it traefik-manager-api node scripts/disable-emergency.js
 */

async function main() {
  try {
    const { disableEmergencyAccess } = await import('../dist/services/emergencyAccess.js');
    await disableEmergencyAccess();
    console.log('✓ Emergency access DISABLED');
  } catch (error) {
    console.error('ERROR:', error.message);
    process.exit(1);
  }
  process.exit(0);
}

main();
