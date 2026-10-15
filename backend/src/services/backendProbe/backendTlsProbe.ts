// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 2 — what a backend REALLY presents, probed by CD directly (not through the edge). Facts, no
 * verdict: does it speak TLS, is its chain valid for the expected name (public roots, or a given CA), does it
 * also answer plain HTTP on that port, and the certificate details. The target goes through the SSRF guard
 * first (resolve → refuse loopback / link-local / cloud metadata, private ranges per the health-check opt-in)
 * and every connection is pinned to the guarded IP. Never throws.
 */
import net from 'net';
import { buildSsrfBlocklist, resolveGuardedIp } from '../ssrfGuard.js';
import { probeCertificate } from '../certificates/tlsProbe.js';

/** Same policy as the health checks (routes/services/healthCheck.ts): private ranges allowed unless opted out. */
const BLOCKLIST = buildSsrfBlocklist({ blockPrivate: process.env.HEALTHCHECK_BLOCK_PRIVATE_IPS === 'true' });

export interface BackendProbeTarget {
  host: string;
  port: number;
  /** The name the chain must be valid for (and the SNI); defaults to `host`. */
  expectedName?: string;
  /** A private CA (PEM) to verify against instead of the public roots. */
  ca?: string;
  timeoutMs?: number;
}

export interface BackendProbeResult {
  /** Something answered on host:port (TLS or plain). False: down, refused, timed out, unresolvable or blocked. */
  reachable: boolean;
  speaksTls: boolean;
  chainValid: boolean | null;
  answersClear: boolean;
  expectedName: string;
  issuer: string | null;
  notAfter: string | null;
  sans: string[];
  verifyError: string | null;
  error: string | null;
}

const CONNECT_FAILURE = /ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|timed out|ENOTFOUND|EAI_AGAIN/i;

/**
 * An HTTP status line, but not the TLS server's own complaint about plain HTTP on its port (nginx answers
 * 400 « The plain HTTP request was sent to HTTPS port », or 497): that port does not serve in clear.
 */
export function isPlainAnswer(head: string): boolean {
  const m = /^HTTP\/\d(?:\.\d)? (\d{3})/.exec(head);
  return !!m && m[1] !== '400' && m[1] !== '497';
}

/** Plain HTTP on the same port? A one-line HEAD, read the status line — nothing followed, nothing sent after. */
export function answersPlainHttp(ip: string, port: number, hostHeader: string, timeoutMs: number): Promise<{ connected: boolean; http: boolean }> {
  return new Promise((resolve) => {
    let settled = false;
    let connected = false;
    let buf = '';
    const done = (http: boolean) => { if (!settled) { settled = true; socket.destroy(); resolve({ connected, http }); } };
    const socket = net.connect({ host: ip, port, timeout: timeoutMs }, () => {
      connected = true;
      socket.write(`HEAD / HTTP/1.0\r\nHost: ${hostHeader.replace(/[^\w.:-]/g, '')}\r\nConnection: close\r\n\r\n`);
    });
    socket.on('data', (d: Buffer) => { buf += d.toString('latin1'); if (buf.includes('\r\n')) done(isPlainAnswer(buf)); });
    socket.on('end', () => done(isPlainAnswer(buf)));
    socket.on('timeout', () => done(false));
    socket.on('error', () => done(false));
  });
}

export async function probeBackendTls(target: BackendProbeTarget): Promise<BackendProbeResult> {
  const expectedName = target.expectedName ?? target.host;
  const timeoutMs = target.timeoutMs ?? 5000;
  const base: BackendProbeResult = { reachable: false, speaksTls: false, chainValid: null, answersClear: false, expectedName, issuer: null, notAfter: null, sans: [], verifyError: null, error: null };
  const ip = await resolveGuardedIp(target.host, BLOCKLIST, 'BackendTlsProbe');
  if (!ip) return { ...base, error: 'unresolvable or blocked by the SSRF guard' };

  const [tlsRes, clear] = await Promise.all([
    probeCertificate(expectedName, { port: target.port, timeoutMs, connectTo: ip, ca: target.ca }),
    answersPlainHttp(ip, target.port, expectedName, timeoutMs),
  ]);
  const tlsConnectFailed = !tlsRes.ok && CONNECT_FAILURE.test(tlsRes.error ?? '');
  const reachable = clear.connected || !tlsConnectFailed;
  if (!reachable) return { ...base, error: tlsRes.error ?? 'unreachable' };
  if (!tlsRes.ok) return { ...base, reachable, answersClear: clear.http, error: tlsRes.error ?? null };
  return {
    ...base, reachable, speaksTls: true, chainValid: tlsRes.chainValid ?? false, answersClear: clear.http,
    issuer: tlsRes.issuer ?? null, notAfter: tlsRes.validTo ?? null, sans: tlsRes.sans ?? [], verifyError: tlsRes.verifyError ?? null,
  };
}
