// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Live TLS handshake against a host: what Traefik REALLY serves on :443. Shared by the
 * on-demand route (GET /certificates/domain/:id/live) and the scheduled sweep (Lot 4).
 * Never throws: an unreachable host yields `{ ok: false, error }`.
 */
import tls from 'tls';

export interface CertProbe {
  ok: boolean;
  hostname: string;
  subject?: string;
  issuer?: string;
  validFrom?: string;
  validTo?: string;
  daysRemaining?: number;
  sans?: string[];
  serialNumber?: string;
  error?: string;
}

export interface ProbeOptions { port?: number; timeoutMs?: number; now?: () => Date }

export function probeCertificate(hostname: string, { port = 443, timeoutMs = 5000, now = () => new Date() }: ProbeOptions = {}): Promise<CertProbe> {
  return new Promise<CertProbe>((resolve) => {
    let settled = false;
    const done = (r: CertProbe) => { if (!settled) { settled = true; resolve(r); } };
    let socket: tls.TLSSocket;
    try {
      socket = tls.connect({ host: hostname, port, servername: hostname, rejectUnauthorized: false, timeout: timeoutMs }, () => {
        const cert = socket.getPeerCertificate(true);
        socket.end();
        if (!cert || !cert.valid_from) return done({ ok: false, error: 'No certificate presented', hostname });
        const validTo = new Date(cert.valid_to);
        const validFrom = new Date(cert.valid_from);
        const daysRemaining = Math.floor((validTo.getTime() - now().getTime()) / 86_400_000);
        const issuer = (cert.issuer?.O as string | undefined) || (cert.issuer?.CN as string | undefined) || 'unknown';
        const subject = (cert.subject?.CN as string | undefined) || hostname;
        const sans = (cert.subjectaltname || '').split(', ').map(s => s.replace(/^DNS:/, '')).filter(Boolean);
        done({ ok: true, hostname, subject, issuer, validFrom: validFrom.toISOString(), validTo: validTo.toISOString(), daysRemaining, sans, serialNumber: cert.serialNumber });
      });
    } catch (err) {
      return done({ ok: false, hostname, error: (err as Error).message });
    }
    socket.on('error', (err: Error) => done({ ok: false, hostname, error: err.message }));
    socket.on('timeout', () => { socket.destroy(); done({ ok: false, hostname, error: 'TLS handshake timed out (the route may not be deployed yet)' }); });
  });
}
