// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Test helper — mounts the REAL settings routes (settingsRoutes.tsx, the table App.tsx renders) and the TLS home's
 * (tlsRoutes.tsx — Settings → Certificates leads there) under a "/" layout route like App's, with a probe of where the router ended. Router warnings ("No routes matched…")
 * are collected so a test can assert there are none: a destination nobody declared fails loudly (no
 * catch-all here, exactly like App.tsx).
 */
import type { ReactNode } from 'react';
import { render } from '@testing-library/react';
import { vi } from 'vitest';
import { MemoryRouter, Routes, Route, Outlet } from 'react-router-dom';
import { SETTINGS_ROUTES } from '../settingsRoutes';
import { TLS_ROUTES } from '../tlsRoutes';
import RouteProbe from './RouteProbe';

/** `layout` stands for App's Layout (e.g. the real one, to click its contextual sidebar). */
export function mountSettingsRoutes(url: string, layout?: (outlet: ReactNode) => ReactNode) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/" element={layout ? layout(<Outlet />) : <Outlet />}>
          {SETTINGS_ROUTES.map((r) => <Route key={r.path} path={r.path} element={r.element} />)}
          {TLS_ROUTES.map((r) => <Route key={r.path} path={r.path} element={r.element} />)}
        </Route>
      </Routes>
      <RouteProbe />
    </MemoryRouter>,
  );
}

/** Starts collecting router warnings; returns a reader of the ones seen so far. */
export function watchRouterWarnings(): () => string[] {
  const seen: string[] = [];
  const keep = (...args: unknown[]) => { const m = args.map(String).join(' '); if (/No routes matched|did not match/i.test(m)) seen.push(m); };
  vi.spyOn(console, 'warn').mockImplementation(keep);
  vi.spyOn(console, 'error').mockImplementation(keep);
  return () => seen;
}
