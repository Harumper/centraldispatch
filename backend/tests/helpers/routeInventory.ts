/**
 * Route inventory for the delegation tests: every route actually mounted (routeTable.ts +
 * the opt-in modules). Express 5 does not keep the path given to router.use(), so the caller
 * must install trackRouterMounts() BEFORE importing any router module.
 */
import { jest } from '@jest/globals';

type Layer = { route?: { path: string | string[]; methods: Record<string, boolean> }; handle?: { stack?: Layer[] }; __mount?: string };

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

function walk(stack: Layer[], prefix: string, out: string[]): void {
  for (const layer of stack) {
    if (layer.route) {
      const paths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
      for (const method of Object.keys(layer.route.methods).filter((m) => m !== '_all')) {
        for (const p of paths) out.push(`${method.toUpperCase()} ${join(prefix, p)}`);
      }
    } else if (layer.handle?.stack) {
      walk(layer.handle.stack, join(prefix, layer.__mount ?? '/'), out);
    }
  }
}

/** "METHOD /full/path" for every route mounted by the app, modules included. */
export async function listAllRoutes(): Promise<string[]> {
  const table = await import('../../src/routeTable.js');
  const out: string[] = [];
  for (const m of [...table.TOKEN_MOUNTS, ...table.PUBLIC_MOUNTS, ...table.PROTECTED_MOUNTS]) walk((m.router as unknown as { stack: Layer[] }).stack, m.prefix, out);
  for (const m of table.MODULE_MOUNTS) {
    const mod = await m.load();
    for (const pub of mod.publicRoutes ?? []) walk((pub.router as unknown as { stack: Layer[] }).stack, `${m.prefix}${pub.prefix}`, out);
    walk((mod.router as unknown as { stack: Layer[] }).stack, m.prefix, out);
  }
  return [...new Set(out)].sort();
}
