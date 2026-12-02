// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Bloc A — Étape 1 : invariant A4 (résolution de conteneur par nom EXACT).
 *
 * Le filtre `name` de Docker est un SUBSTRING match : `traefik-demo` ramène
 * aussi `traefik-demo-dynamic`, `traefik-democorp-fr`, `…-rollback`.
 * Invariant : `findContainerByName` ne retourne un conteneur que si l'un de ses
 * Names vaut EXACTEMENT `/<name>` — jamais un sibling, jamais `containers[0]`.
 */
import { describe, it, expect } from '@jest/globals';
import { findContainerByName } from '../src/services/traefik/dockerClient.js';

/** Fabrique un faux client Dockerode dont listContainers imite le substring match. */
function fakeClient(all: Array<{ Id: string; Names: string[]; State?: string }>) {
  return {
    listContainers: async ({ filters }: { filters?: { name?: string[] } } = {}) => {
      const needle = filters?.name?.[0];
      // Reproduit le SUBSTRING match de l'API Docker.
      return needle ? all.filter(c => c.Names.some(n => n.replace(/^\//, '').includes(needle))) : all;
    },
  } as never;
}

describe('A4 — findContainerByName (exact match)', () => {
  it('ne matche jamais un sibling substring (demo vs demo-dynamic)', async () => {
    const client = fakeClient([
      { Id: 'A', Names: ['/traefik-demo'], State: 'running' },
      { Id: 'B', Names: ['/traefik-demo-dynamic'], State: 'running' },
      { Id: 'C', Names: ['/traefik-democorp-fr'], State: 'running' },
    ]);
    const info = await findContainerByName('traefik-demo', { client });
    expect(info?.Id).toBe('A');
  });

  it('retourne null si aucun exact, même si un -rollback existe', async () => {
    const client = fakeClient([
      { Id: 'R', Names: ['/traefik-demo-rollback'], State: 'created' },
    ]);
    expect(await findContainerByName('traefik-demo', { client })).toBeNull();
  });

  it('matche le bon conteneur même quand un -rollback coexiste', async () => {
    // Scénario faux-négatif update : le nouveau conteneur ET son rollback coexistent.
    const client = fakeClient([
      { Id: 'NEW', Names: ['/traefik-demo'], State: 'running' },
      { Id: 'OLD', Names: ['/traefik-demo-rollback'], State: 'exited' },
    ]);
    const info = await findContainerByName('traefik-demo', { client });
    expect(info?.Id).toBe('NEW');
    expect(info?.State).toBe('running');
  });

  it('retourne null quand la liste est vide', async () => {
    expect(await findContainerByName('traefik-absent', { client: fakeClient([]) })).toBeNull();
  });

  it('gère le préfixe de nom Docker (slash de tête)', async () => {
    const client = fakeClient([{ Id: 'X', Names: ['/traefik-exact'], State: 'running' }]);
    expect((await findContainerByName('traefik-exact', { client }))?.Id).toBe('X');
  });

  it('honore all:false sans changer la sémantique de match exact', async () => {
    const client = fakeClient([
      { Id: 'A', Names: ['/traefik-demo'], State: 'running' },
      { Id: 'B', Names: ['/traefik-demo-dynamic'], State: 'running' },
    ]);
    const info = await findContainerByName('traefik-demo', { client, all: false });
    expect(info?.Id).toBe('A');
  });
});
