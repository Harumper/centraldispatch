// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Open-core boundary (front). The core never imports ee/ by name: Pro screens are reached
 * through ee/<name>/index.ts, found by import.meta.glob — in the core edition the directory is
 * absent, the glob is empty and a Pro component renders nothing (the server also reports the
 * feature off, so the UI does not offer it). Same contract as backend/src/eeRegistry.ts.
 */
import { lazy, type ComponentType } from 'react';

export type EeModuleName = 'vpn' | 'delegation' | 'agent' | 'masterHa';
const loaders = import.meta.glob('./ee/*/index.ts') as Record<string, () => Promise<Record<string, unknown>>>;
const keyOf = (name: EeModuleName) => `./ee/${name}/index.ts`;
const Nothing = () => null;

export const isEeAvailable = (name: EeModuleName): boolean => keyOf(name) in loaders;

/** A lazily loaded Pro component (render it inside <Suspense>); renders nothing when the module is absent. */
export function eeLazy<P extends object>(name: EeModuleName, exportName: string) {
  const load = loaders[keyOf(name)];
  return lazy(async () => ({ default: ((load ? (await load())[exportName] : undefined) ?? Nothing) as ComponentType<P> }));
}
