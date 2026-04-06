#!/usr/bin/env node
/**
 * Setup Emergency Access Account (Break Glass)
 *
 * Usage:
 *   docker exec -it traefik-manager-api node scripts/setup-emergency.js
 *
 * You will be prompted to enter a password (min 16 characters).
 * The password is hashed and stored in the database.
 * The account is created DISABLED — use enable-emergency.js to activate.
 */

const readline = require('readline');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

function prompt(question) {
  return new Promise((resolve) => rl.question(question, resolve));
}

async function main() {
  console.log('=== CentralDispatch Emergency Access Setup ===\n');
  console.log('This creates a break glass admin account for use when SSO is unavailable.');
  console.log('The account will be DISABLED until explicitly enabled.\n');

  const password = await prompt('Enter emergency password (min 16 chars): ');

  if (password.length < 16) {
    console.error('ERROR: Password must be at least 16 characters');
    process.exit(1);
  }

  const confirm = await prompt('Confirm password: ');
  if (password !== confirm) {
    console.error('ERROR: Passwords do not match');
    process.exit(1);
  }

  try {
    const { setupEmergencyAccount } = await import('../dist/services/emergencyAccess.js');
    await setupEmergencyAccount(password);
    console.log('\n✓ Emergency account created successfully');
    console.log('  Email: emergency@centraldispatch.local');
    console.log('  Status: DISABLED (use enable-emergency.js to activate)');
    console.log('\n  Store this password securely (password manager, sealed envelope).');
    console.log('  It cannot be recovered — only reset by running this script again.\n');
  } catch (error) {
    console.error('ERROR:', error.message);
    process.exit(1);
  }

  rl.close();
  process.exit(0);
}

main();
