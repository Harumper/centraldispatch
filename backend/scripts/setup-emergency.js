#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Setup Emergency Access Account (Break Glass)
 * Usage: docker exec -it traefik-manager-api node scripts/setup-emergency.js
 */
import readline from 'readline';
import { setupEmergencyAccount } from '../dist/services/emergencyAccess.js';

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const prompt = (q) => new Promise((resolve) => rl.question(q, resolve));

async function main() {
  console.log('=== CentralDispatch Emergency Access Setup ===\n');
  console.log('Creates a break glass admin account for when SSO is unavailable.\n');

  const password = await prompt('Enter emergency password (min 16 chars): ');
  if (password.length < 16) { console.error('ERROR: Password must be at least 16 characters'); process.exit(1); }

  const confirm = await prompt('Confirm password: ');
  if (password !== confirm) { console.error('ERROR: Passwords do not match'); process.exit(1); }

  try {
    await setupEmergencyAccount(password);
    console.log('\n✓ Emergency account created (DISABLED)');
    console.log('  Email: emergency@centraldispatch.local');
    console.log('  Activate: node scripts/enable-emergency.js\n');
  } catch (e) { console.error('ERROR:', e.message); process.exit(1); }
  rl.close(); process.exit(0);
}
main();
