// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Open-core E1-d — Pro migrations live in the common migrations folder (option ii): they must be
 * INERT for a core install (no ee/ code). Each Pro migration may create its own tables and, on a
 * core table, only: add a NULLABLE column, add a foreign key to a Pro table, index a column a
 * Pro migration added, extend a core enum, or insert rows whose source is a Pro table (empty on a
 * core install). Any other change to a core table — and any migration touching a Pro table
 * without being declared Pro — fails, forcing the decision for every future migration.
 */
import { describe, it, expect } from '@jest/globals';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

/** The Pro (ee/) migrations — VPN remote backends, per-container delegation (incl. the cert broker consumers), backend cert agents, Master standby hosts. */
const EE_MIGRATIONS = [
  '20261006000000_vpn_settings',
  '20261007000000_vpn_machines',
  '20261008000000_vpn_offlan_backends',
  '20261009000000_vpn_remote_backend_1to1',
  '20261010000000_vpn_public_host',
  '20261011000000_delegation_client_grants',
  '20261012000000_vpn_jit_enrollment',
  '20261013000000_vpn_throwaway_enrollment',
  '20261014000000_vpn_drop_link_enrollment',
  '20261015000000_vpn_service_switch',
  '20261022000000_cert_broker_consumers',
  '20261023000001_cert_broker_dispatcher_identity',
  '20261024000000_agent_backend_certs',
  '20261025000000_agent_rotation_updates',
  '20261026000000_ha_standby_hosts',
  '20261028000001_c2_broker_auth_failures',
  '20261029000001_c3_agent_target_at',
  '20261111000000_agents_central_only', // data only: the agents and their deployments ISOLATED → CENTRAL
  '20261112000000_agent_deployment_domain', // lot T2: agent_deployments.domainId (nullable, unique, FK → Domain) + backfill
  '20261113000000_agent_deployment_domain_required', // lot T3.3b: agent_deployments.domainId NOT NULL
  '20261115000000_drop_agent_tables', // retrait de l'agent, lot 6: the four agent / standby tables and their enums dropped
  '20261118000000_drop_cert_consumers', // the broker consumers' tables (CertConsumer, CertConsumerDomain) dropped — no reader left
];

const DIR = new URL('../src/prisma/migrations/', import.meta.url).pathname;
const migrations = readdirSync(DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const statements = (name: string) => readFileSync(join(DIR, name, 'migration.sql'), 'utf8')
  .split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
  .split(';').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);

const created = (names: string[], re: RegExp) => new Set(names.flatMap((n) => statements(n).flatMap((s) => [...s.matchAll(re)].map((m) => m[1]))));
const isEe = (n: string) => EE_MIGRATIONS.includes(n);
const coreTables = created(migrations.filter((n) => !isEe(n)), /^CREATE TABLE "([^"]+)"/g);
const proTables = created(migrations.filter(isEe), /^CREATE TABLE "([^"]+)"/g);
const coreTypes = created(migrations.filter((n) => !isEe(n)), /^CREATE TYPE "([^"]+)"/g);
const eeColumns = new Set(EE_MIGRATIONS.flatMap((n) => statements(n).flatMap((s) => {
  const m = s.match(/^ALTER TABLE "([^"]+)" ADD COLUMN "([^"]+)"/);
  return m && coreTables.has(m[1]) ? [`${m[1]}.${m[2]}`] : [];
})));

/** The table (or type) a statement changes, and its kind. */
function subject(s: string): { kind: string; name: string } | null {
  const rules: Array<[RegExp, string]> = [
    [/^ALTER TABLE "([^"]+)"/, 'alter'], [/^CREATE (?:UNIQUE )?INDEX "[^"]+" ON "([^"]+)"/, 'index'],
    [/^INSERT INTO "([^"]+)"/, 'insert'], [/^UPDATE "([^"]+)"/, 'update'], [/^DELETE FROM "([^"]+)"/, 'delete'],
    [/^DROP TABLE (?:IF EXISTS )?"([^"]+)"/, 'drop'], [/^ALTER TYPE "([^"]+)"/, 'type'], [/^CREATE TABLE "([^"]+)"/, 'create'],
    [/^CREATE TYPE "([^"]+)"/, 'createType'], [/^DROP INDEX "([^"]+)"/, 'dropIndex'],
  ];
  for (const [re, kind] of rules) { const m = s.match(re); if (m) return { kind, name: m[1] }; }
  return null;
}

/** Why a Pro-migration statement on a core table is NOT inert, or null when it is. */
function coreViolation(s: string): string | null {
  const sub = subject(s);
  if (!sub) return null;
  if (sub.kind === 'type') return coreTypes.has(sub.name) && !/ ADD VALUE /.test(s) ? 'changes a core enum beyond ADD VALUE' : null;
  if (sub.kind === 'dropIndex') {
    const table = [...coreTables].find((t) => sub.name.startsWith(`${t}_`));
    return table && ![...eeColumns].some((c) => sub.name.startsWith(c.replace('.', '_'))) ? 'drops a core index' : null;
  }
  if (!coreTables.has(sub.name)) return null;
  if (sub.kind === 'alter') {
    if (/ ADD COLUMN /.test(s)) return / NOT NULL/.test(s) ? 'adds a NOT NULL column to a core table' : null;
    if (/ ADD CONSTRAINT .* FOREIGN KEY .* REFERENCES "([^"]+)"/.test(s)) {
      const ref = s.match(/ REFERENCES "([^"]+)"/)![1];
      return proTables.has(ref) ? null : 'adds a foreign key between core tables';
    }
    return 'alters a core table';
  }
  if (sub.kind === 'index') {
    const col = s.match(/ ON "[^"]+"\("([^"]+)"\)/)?.[1];
    return col && eeColumns.has(`${sub.name}.${col}`) ? null : 'indexes a core column';
  }
  if (sub.kind === 'insert') {
    const from = s.match(/ FROM "([^"]+)"/g)?.map((f) => f.slice(7, -1)) ?? [];
    return from.length && proTables.has(from.filter((f) => f !== sub.name)[0] ?? '') ? null : 'inserts core rows not sourced from a Pro table';
  }
  return `${sub.kind} on a core table`;
}

describe('Pro migrations are inert for a core install', () => {
  it('every declared Pro migration exists', () => {
    expect(EE_MIGRATIONS.filter((n) => !migrations.includes(n))).toEqual([]);
  });
  it('the analysis sees the real schema (core vs Pro tables, Pro columns on core tables)', () => {
    expect([...proTables].sort()).toEqual(['CertConsumer', 'CertConsumerDomain', 'agent_deployments', 'agent_pki', 'agent_registrations', 'ha_standby_hosts', 'mesh_nodes', 'user_instance_grants', 'vpn_enrollment_sessions', 'vpn_pending_enrollments', 'vpn_settings']);
    for (const t of ['Backend', 'User', 'TraefikInstance', 'Domain']) expect(coreTables).toContain(t);
    expect([...eeColumns].sort()).toEqual(['AcmeChallengeRecord.consumerId', 'Backend.meshNodeId']);
  });
  it('they change core tables only in inert ways (nullable column, FK to Pro, enum value, Pro-sourced rows)', () => {
    const bad = EE_MIGRATIONS.flatMap((n) => statements(n).map((s) => [n, s, coreViolation(s)] as const).filter(([, , v]) => v !== null));
    expect(bad.map(([n, s, v]) => `${n}: ${v} — ${s.slice(0, 120)}`)).toEqual([]);
  });
  it('a migration that touches a Pro table is declared Pro (no undeclared Pro change in the core)', () => {
    const undeclared = migrations.filter((n) => !isEe(n)).flatMap((n) => statements(n)
      .filter((s) => { const sub = subject(s); return !!sub && proTables.has(sub.name); }).map((s) => `${n}: ${s.slice(0, 100)}`));
    expect(undeclared).toEqual([]);
  });
  it('the checker catches a non-inert change (self-test)', () => {
    expect(coreViolation('ALTER TABLE "Backend" ADD COLUMN "x" TEXT NOT NULL')).toMatch(/NOT NULL/);
    expect(coreViolation('UPDATE "Backend" SET "host" = \'x\'')).toMatch(/update/);
    expect(coreViolation('ALTER TABLE "Backend" DROP COLUMN "host"')).toMatch(/alters/);
    expect(coreViolation('ALTER TABLE "Backend" ADD COLUMN "meshNodeId" TEXT')).toBeNull();
  });
});
