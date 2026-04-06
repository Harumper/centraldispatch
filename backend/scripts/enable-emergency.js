#!/usr/bin/env node
/**
 * Enable Emergency Access (Break Glass)
 *
 * Usage:
 *   docker exec -it traefik-manager-api node scripts/enable-emergency.js
 *
 * Activates the emergency admin account for 4 hours.
 * Notifications are sent on all configured channels.
 */

async function main() {
  console.log('=== CentralDispatch Emergency Access ===\n');

  try {
    const { enableEmergencyAccess } = await import('../dist/services/emergencyAccess.js');
    const expiresAt = await enableEmergencyAccess();

    console.log('✓ Emergency access ENABLED');
    console.log(`  Expires: ${expiresAt.toISOString()}`);
    console.log('  Login: /login with emergency@centraldispatch.local');
    console.log('\n  ⚠ All notification channels will be alerted on login.');
    console.log('  ⚠ To disable early: node scripts/disable-emergency.js\n');
  } catch (error) {
    console.error('ERROR:', error.message);
    process.exit(1);
  }

  process.exit(0);
}

main();
