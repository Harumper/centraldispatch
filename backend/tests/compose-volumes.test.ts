// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * F2 — what the production API keeps across its recreation: the snapshots on a HOST directory (HOST_BACKUPS_PATH, copied
 * off the machine without docker; created by setup.sh), the internal state on a named volume (traefik_manager_data) —
 * and the entrypoint hands both mount roots to uid 2000 at start (never recursively; F3: the backups' owner only).
 */
import { describe, it, expect } from '@jest/globals';
import { readFileSync, existsSync } from 'fs';
import yaml from 'js-yaml';

const ROOT = process.env.REPO_ROOT ?? new URL('../../', import.meta.url).pathname;
const ENTRYPOINT = new URL('../docker-entrypoint.sh', import.meta.url).pathname;

describe('the entrypoint takes over the mount roots of the persisted directories', () => {
  const entry = () => readFileSync(ENTRYPOINT, 'utf8');
  it('/app/data is in its list (root chowned, then only files still owned by root) — never recursively', () => {
    const list = /for dir in ([^;]+); do/.exec(entry())?.[1]?.split(/\s+/) ?? [];
    expect(list).toContain('/app/data');
    expect(entry()).not.toMatch(/chown -R/);
  });
  it('F3 — /app/backups: its OWNER only (the cd-backups group and setgid bit kept), 2750 re-asserted', () => {
    expect(entry()).toMatch(/chown "\$APP_UID" \/app\/backups && chmod 2750 \/app\/backups/);
    expect(entry()).toMatch(/find \/app\/backups -xdev -user 0 -exec chown "\$APP_UID" \{\} \+/);
    expect(entry()).not.toMatch(/chown "\$APP_UID:\$APP_GID" \/app\/backups/);
  });
});

(existsSync(`${ROOT}/docker-compose.prod.yml`) ? describe : describe.skip)('production compose — persisted across a recreation of the API', () => {
  const compose = () => yaml.load(readFileSync(`${ROOT}/docker-compose.prod.yml`, 'utf8')) as { services: Record<string, { volumes?: string[] }>; volumes: Record<string, { name?: string }> };
  it('snapshots: the HOST directory HOST_BACKUPS_PATH (default backups/ next to the compose file)', () => {
    expect(compose().services.api.volumes).toContain('${HOST_BACKUPS_PATH:-./backups}:/app/backups');
  });
  it('internal state: the named volume traefik_manager_data', () => {
    expect(compose().services.api.volumes).toContain('app_data:/app/data');
    expect(compose().volumes.app_data).toEqual({ name: 'traefik_manager_data' });
  });
  (existsSync(`${ROOT}/setup.sh`) ? it : it.skip)('setup.sh writes HOST_BACKUPS_PATH and protects it (F3: group cd-backups, 2000:cd-backups 2750, archives 0640)', () => {
    const setup = readFileSync(`${ROOT}/setup.sh`, 'utf8');
    expect(setup).toMatch(/^HOST_BACKUPS_PATH=\$SCRIPT_DIR\/backups$/m);
    expect(setup).toMatch(/groupadd -f cd-backups/);
    expect(setup).toMatch(/usermod -aG cd-backups/);
    expect(setup).toMatch(/chown 2000:cd-backups "\$BACKUPS_DIR" && \$AS_ROOT chmod 2750 "\$BACKUPS_DIR"/);
    expect(setup).toMatch(/-exec chgrp cd-backups \{\} \+ -exec chmod 0640 \{\} \+/);
  });
});
