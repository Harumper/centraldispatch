// SPDX-License-Identifier: AGPL-3.0-or-later
/** Track 1 lot 1: the WAF says which CRS / ModSecurity it runs, and "up to date" only when it provably is. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import WafImageCard from './WafImageCard';
import type { WafImageData } from '../../hooks/useWafStatus';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, string>) => (o?.running ? `${k}:${o.running}` : k) }) }));

const DIGEST = `sha256:f12da37e72e2${'0'.repeat(52)}`;
const target: WafImageData['target'] = {
  ref: `owasp/modsecurity-crs@${DIGEST}`, digest: DIGEST, tag: '4.30.0-nginx-alpine-202610051210',
  crsVersion: '4.30.0', modsecVersion: '3.0.17', imageDate: '2026-10-05', source: 'pinned',
};
const image = (running: string | null, upToDate: boolean): WafImageData => ({ running, runningDigest: upToDate ? DIGEST : null, target, upToDate });

describe('WafImageCard', () => {
  it('shows CRS, ModSecurity, image date and the short digest', () => {
    render(<WafImageCard image={image(target.ref, true)} isWafDeployed />);
    for (const v of ['4.30.0', '3.0.17', '2026-10-05', 'f12da37e72e2']) expect(screen.getByText(v)).toBeInTheDocument();
    expect(screen.getByText('image.upToDate')).toBeInTheDocument();
    expect(screen.queryByText('image.update')).toBeNull();
  });

  it('a WAF on another image: "update available", the running image named, Update recreates (redeploy)', () => {
    const update = { mutate: vi.fn(), isPending: false };
    render(<WafImageCard image={image('ghcr.io/harumper/centraldispatch/waf:latest', false)} isWafDeployed update={update} />);
    expect(screen.getByText('image.updateAvailable')).toBeInTheDocument();
    expect(screen.getByText('image.updateText:ghcr.io/harumper/centraldispatch/waf:latest')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /image.update/ }));
    expect(update.mutate).toHaveBeenCalledTimes(1);
  });

  it('read-only surface (no update prop): the state is told, no button', () => {
    render(<WafImageCard image={image(null, false)} isWafDeployed />);
    expect(screen.getByText('image.updateText:image.unknownImage')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('not deployed: target versions, no up-to-date claim; an override is flagged as not vouched for', () => {
    const override = { ...image(null, false), target: { ...target, source: 'override' as const, crsVersion: null, modsecVersion: null, imageDate: null } };
    render(<WafImageCard image={override} isWafDeployed={false} />);
    expect(screen.getByText('image.notDeployed')).toBeInTheDocument();
    expect(screen.getByText('image.override')).toBeInTheDocument();
    expect(screen.queryByText(/image.upToDate|image.updateAvailable/)).toBeNull();
    expect(screen.queryByText('4.30.0')).toBeNull();
  });
});
