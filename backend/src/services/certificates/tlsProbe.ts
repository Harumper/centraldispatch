// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Live TLS handshake against a host: what Traefik REALLY serves on :443. Shared by the
 * on-demand route (GET /certificates/domain/:id/live) and the scheduled sweep (Lot 4).
 * Never throws: an unreachable host yields `{ ok: false, error }`.
 */
import tls from 'tls';
import net from 'net';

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
  /** Track 2 brique 2: the chain is valid for `hostname` against the public roots (or `ca`), identity checked. */
  chainValid?: boolean;
  /** Why it is not (Node's authorizationError: e.g. DEPTH_ZERO_SELF_SIGNED_CERT, ERR_TLS_CERT_ALTNAME_INVALID). */
  verifyError?: string;
}

/**
 * `connectTo`: the address actually dialled (a guarded, pinned IP) while `hostname` stays the name the chain
 * must be valid for and the SNI sent — decoupled for a backend reached by IP with an expected name
 * (Track 2 brique 2). `ca`: a private CA to verify against instead of the public roots. Defaults keep the
 * historical behaviour (dial the name, verify against the system roots).
 */
export interface ProbeOptions { port?: number; timeoutMs?: number; now?: () => Date; connectTo?: string; ca?: string }

export function probeCertificate(hostname: string, { port = 443, timeoutMs = 5000, now = () => new Date(), connectTo, ca }: ProbeOptions = {}): Promise<CertProbe> {
  return new Promise<CertProbe>((resolve) => {
    let settled = false;
    const done = (r: CertProbe) => { if (!settled) { settled = true; resolve(r); } };
    let socket: tls.TLSSocket;
    try {
      // rejectUnauthorized:false — observe, never refuse: Node still fills authorized / authorizationError (chain + identity).
      socket = tls.connect({ host: connectTo ?? hostname, port, servername: net.isIP(hostname) ? undefined : hostname, ca, rejectUnauthorized: false, timeout: timeoutMs }, () => {
        const cert = socket.getPeerCertificate(true);
        socket.end();
        if (!cert || !cert.valid_from) return done({ ok: false, error: 'No certificate presented', hostname });
        const validTo = new Date(cert.valid_to);
        const validFrom = new Date(cert.valid_from);
        const daysRemaining = Math.floor((validTo.getTime() - now().getTime()) / 86_400_000);
        const issuer = (cert.issuer?.O as string | undefined) || (cert.issuer?.CN as string | undefined) || 'unknown';
        const subject = (cert.subject?.CN as string | undefined) || hostname;
        const sans = (cert.subjectaltname || '').split(', ').map(s => s.replace(/^DNS:/, '')).filter(Boolean);
        const verifyError = socket.authorized ? undefined : String(socket.authorizationError ?? 'unverified');
        done({ ok: true, hostname, subject, issuer, validFrom: validFrom.toISOString(), validTo: validTo.toISOString(), daysRemaining, sans, serialNumber: cert.serialNumber, chainValid: socket.authorized, verifyError });
      });
    } catch (err) {
      return done({ ok: false, hostname, error: (err as Error).message });
    }
    socket.on('error', (err: Error) => done({ ok: false, hostname, error: err.message }));
    socket.on('timeout', () => { socket.destroy(); done({ ok: false, hostname, error: 'TLS handshake timed out (the route may not be deployed yet)' }); });
  });
}
