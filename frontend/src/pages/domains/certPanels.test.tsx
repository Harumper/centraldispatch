// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The two panels extracted from CertificateTab (pure code move). Pins their
 * rendering so the split cannot silently change what the tab shows.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../../i18n'; // real resources: the EN strings asserted below must resolve
import AcmeLogsPanel from './AcmeLogsPanel';
import LiveCertPanel from './LiveCertPanel';

vi.mock('../../utils/formatDate', () => ({ formatDateTime: (s: string) => `fmt(${s})` }));

describe('AcmeLogsPanel', () => {
  const lines = [
    { type: 'info', message: 'Obtaining certificate for pve.lab.example.test' },
    { type: 'error', message: 'acme: error presenting token: rate limit' },
    { type: 'error', message: 'Unable to obtain ACME certificate: fail' },
  ];

  it('collapsed: shows the error count badge; expanded: the lines, errors highlighted, refresh wired', async () => {
    const onRefresh = vi.fn();
    render(<AcmeLogsPanel lines={lines} isLoading={false} onRefresh={onRefresh} />);
    expect(screen.getByText('2 errors in the last log window')).toBeInTheDocument();
    expect(screen.queryByText(lines[0].message)).toBeNull();

    await userEvent.click(screen.getByText('Recent ACME activity'));
    expect(screen.getByText(lines[0].message)).toBeInTheDocument();
    expect(screen.getByText(lines[1].message)).toHaveClass('text-red-300');
    expect(screen.getByText(lines[0].message)).not.toHaveClass('text-red-300');
    await userEvent.click(screen.getByText('Refresh'));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('no error → green line count; empty → hint; fetch error → amber box', async () => {
    const { unmount } = render(<AcmeLogsPanel lines={[lines[0]]} isLoading={false} onRefresh={() => {}} />);
    expect(screen.getByText('1 line, no error')).toBeInTheDocument();
    unmount();
    render(<AcmeLogsPanel lines={[]} error="docker logs unavailable" isLoading={false} onRefresh={() => {}} />);
    await userEvent.click(screen.getByText('Recent ACME activity'));
    expect(screen.getByText('docker logs unavailable')).toBeInTheDocument();
    expect(screen.queryByText(/No ACME-related lines/)).toBeNull();
  });
});

describe('LiveCertPanel', () => {
  it('loading state', () => {
    render(<LiveCertPanel data={undefined} isLoading onRefresh={() => {}} />);
    expect(screen.getByText(/Probing the certificate/)).toBeInTheDocument();
  });

  it('unreachable: red box with hostname, error and re-check', async () => {
    const onRefresh = vi.fn();
    render(<LiveCertPanel data={{ ok: false, hostname: 'pve.lab.example.test', error: 'ECONNREFUSED' }} isLoading={false} onRefresh={onRefresh} />);
    expect(screen.getByText('Certificate not reachable')).toBeInTheDocument();
    expect(screen.getByText('pve.lab.example.test')).toBeInTheDocument();
    expect(screen.getByText('ECONNREFUSED')).toBeInTheDocument();
    await userEvent.click(screen.getByTitle('Re-check now'));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('served certificate: issuer, dates, days remaining with renewal hint, SANs capped at 8', () => {
    const sans = Array.from({ length: 10 }, (_, i) => `s${i}.lab.example.test`);
    render(<LiveCertPanel data={{ ok: true, hostname: 'pve.lab.example.test', issuer: "Let's Encrypt", subject: 'CN=pve.lab.example.test',
      validFrom: '2026-09-01', validTo: '2026-11-30', daysRemaining: 10, sans }} isLoading={false} onRefresh={() => {}} />);
    expect(screen.getByText("Let's Encrypt")).toBeInTheDocument();
    expect(screen.getByText('fmt(2026-09-01)')).toBeInTheDocument();
    expect(screen.getByText('10 days — renewal upcoming')).toBeInTheDocument();
    expect(screen.getByText(/\+2$/)).toBeInTheDocument();
  });

  it('expired certificate is flagged', () => {
    render(<LiveCertPanel data={{ ok: true, hostname: 'h', daysRemaining: 0 }} isLoading={false} onRefresh={() => {}} />);
    expect(screen.getByText('0 days — EXPIRED')).toBeInTheDocument();
  });
});
