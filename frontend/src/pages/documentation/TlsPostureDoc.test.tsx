// SPDX-License-Identifier: AGPL-3.0-or-later
/** Track 2 — the in-app documentation of the backend TLS posture: the six states, probed vs deduced, strict bridging. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import TlsPostureDoc from './TlsPostureDoc';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

describe('TlsPostureDoc', () => {
  it('documents the six posture states in the Transit vocabulary, and every point (probe, cadence, strict, anchor, check) — no agent any more', () => {
    render(<TlsPostureDoc />);
    for (const s of ['verified', 'unverified', 'unverifiable', 'clear', 'passthrough', 'tunnel']) expect(screen.getByText(`domains:transit.legend.${s}`)).toBeInTheDocument();
    for (const p of ['probe', 'cadence', 'strict', 'anchor', 'check']) expect(screen.getByText(`docs:tlsPosture.${p}Strong`)).toBeInTheDocument();
    expect(screen.queryByText('docs:tlsPosture.agentStrong')).toBeNull();
    expect(screen.getByText('docs:tlsPosture.honesty')).toBeInTheDocument();
  });
});
