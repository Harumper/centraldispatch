// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Route inventory for the delegation tests: every route actually mounted (routeTable.ts +
 * the opt-in modules). Express 5 does not keep the path given to router.use(), so the caller
 * must install trackRouterMounts() BEFORE importing any router module.
 */
import { jest } from '@jest/globals';

type Layer = { route?: { path: string | string[]; methods: Record<string, boolean>; stack?: Array<{ handle: unknown }> }; handle?: { stack?: Layer[] }; __mount?: string };

export async function trackRouterMounts(): Promise<void> {
  const real = await import('express');
  const RealRouter = real.Router;
  const Tracked = ((...args: Parameters<typeof RealRouter>) => {
    const router = RealRouter(...args) as unknown as { use: (...a: unknown[]) => unknown; stack: Layer[] };
    const use = router.use.bind(router);
    router.use = (...a: unknown[]) => {
      const before = router.stack.length;
      const out = use(...a);
      const mount = typeof a[0] === 'string' ? a[0] : '/';
      for (let i = before; i < router.stack.length; i++) router.stack[i].__mount = mount;
      return out;
    };
    return router;
  }) as unknown as typeof RealRouter;
  const expressFn = Object.assign((...a: Parameters<typeof real.default>) => real.default(...a), real.default, { Router: Tracked });
  jest.unstable_mockModule('express', () => ({ ...real, default: expressFn, Router: Tracked }));
}

const join = (...parts: string[]) => {
  const p = parts.join('/').replace(/\/+/g, '/').replace(/\/$/, '');
  return p === '' ? '/' : p;
};

type Visit = (route: string, handlers: unknown[]) => void;

function walk(stack: Layer[], prefix: string, out: string[], visit?: Visit): void {
  for (const layer of stack) {
    if (layer.route) {
      const paths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
      const handlers = (layer.route.stack ?? []).map((l) => l.handle);
      for (const method of Object.keys(layer.route.methods).filter((m) => m !== '_all')) {
        for (const p of paths) {
          const r = `${method.toUpperCase()} ${join(prefix, p)}`;
          out.push(r);
          visit?.(r, handlers);
        }
      }
    } else if (layer.handle?.stack) {
      walk(layer.handle.stack, join(prefix, layer.__mount ?? '/'), out, visit);
    }
  }
}

/** "METHOD /full/path" for every route mounted by the app, modules included (visit: its handler chain). */
export async function listAllRoutes(visit?: Visit): Promise<string[]> {
  const table = await import('../../../src/routeTable.js');
  const out: string[] = [];
  for (const m of [...table.ACME_MOUNTS, ...table.TOKEN_MOUNTS, ...table.PUBLIC_MOUNTS, ...table.PROTECTED_MOUNTS]) walk((m.router as unknown as { stack: Layer[] }).stack, m.prefix, out, visit);
  const { loadEeModule } = await import('../../../src/eeRegistry.js');
  for (const m of table.MODULE_MOUNTS) {
    const mod = await loadEeModule(m.name);
    if (!mod) throw new Error(`ee module ${m.name} missing: the inventory covers the full edition`);
    for (const pub of mod.publicRoutes ?? []) walk((pub.router as unknown as { stack: Layer[] }).stack, `${m.prefix}${pub.prefix}`, out, visit);
    for (const extra of mod.protectedMounts ?? []) walk((extra.router as unknown as { stack: Layer[] }).stack, extra.prefix, out, visit);
    walk((mod.router as unknown as { stack: Layer[] }).stack, m.prefix, out, visit);
  }
  const ha = await loadEeModule(table.MASTER_HA_MOUNT.name); // lot UI-4c: no flag, mounted with the edition
  if (!ha) throw new Error('ee module masterHa missing: the inventory covers the full edition');
  walk((ha.router as unknown as { stack: Layer[] }).stack, table.MASTER_HA_MOUNT.prefix, out, visit);
  return [...new Set(out)].sort();
}
