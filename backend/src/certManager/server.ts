// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot CM — the cert-manager's HTTP endpoint, never published on the host: reachable on the Master's
 * ACME channel (cd-acme-*) and the compose network (the API) — nothing secret is served here:
 *  - GET /.well-known/acme-challenge/<token>: the HTTP-01 answer of an order it runs (else 404,
 *    the same for every miss) — the Master's :80 ACME router points here;
 *  - GET /health: its last health summary (names and dates only), 503 before the first heartbeat.
 */
import http from 'node:http';
import { answerFor } from '../services/certSocle/http01.js';

const ACME_PREFIX = '/.well-known/acme-challenge/';

export function createCertManagerHandler(health: () => unknown) {
  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const url = (req.url ?? '/').split('?')[0];
    const send = (status: number, type: string, body: string) => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(req.method === 'HEAD' ? undefined : body); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain', 'Method not allowed');
    try {
      if (url.startsWith(ACME_PREFIX)) {
        const answer = await answerFor(decodeURIComponent(url.slice(ACME_PREFIX.length)));
        return answer ? send(200, 'text/plain', answer) : send(404, 'text/plain', 'Not found');
      }
      if (url === '/health') {
        const h = health();
        return h ? send(200, 'application/json', JSON.stringify(h)) : send(503, 'application/json', '{"status":"starting"}');
      }
      return send(404, 'text/plain', 'Not found');
    } catch (error) {
      console.error('[CertManager] request failed:', (error as Error).message);
      return send(500, 'text/plain', 'Error');
    }
  };
}
