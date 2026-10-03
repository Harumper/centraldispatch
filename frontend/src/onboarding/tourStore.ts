// SPDX-License-Identifier: AGPL-3.0-or-later
import { create } from 'zustand';
import type { TourStepId } from './tourSteps';

/** Run state of the guided tour (in memory). Persistence per user comes in T3. */
interface TourState {
  active: boolean;
  acknowledged: TourStepId[];
  skippedThisSession: boolean;
  start: () => void;
  acknowledge: (id: TourStepId) => void;
  skip: () => void;
  stop: () => void;
}

export const useTourStore = create<TourState>((set) => ({
  active: false,
  acknowledged: [],
  skippedThisSession: false,
  start: () => set({ active: true, acknowledged: [], skippedThisSession: false }),
  acknowledge: (id) => set((s) => (s.acknowledged.includes(id) ? s : { acknowledged: [...s.acknowledged, id] })),
  skip: () => set({ active: false, skippedThisSession: true }),
  stop: () => set({ active: false }),
}));
