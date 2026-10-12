// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Cert broker (lot 4) — the endpoints a MACHINE consumer calls (token, not session), lego `httpreq`
 * compatible (HTTPREQ_MODE=RAW, HTTPREQ_ENDPOINT=<CD>/api/delegation/cert-broker, Basic auth):
 *   POST /present     { domain, token, keyAuth }   → 200 | 401 | 403 (outside its perimeter) | 429
 *   POST /cleanup     { domain, token, keyAuth }   → 200 | 401 | 403
 *   POST /certificate { certificate: "<PEM chain>" } (ISOLATED consumers: report the public cert) → 201
 * Mounted on the LAN path (API) and behind the VPN relay (brokerVpnSocket.ts). Any authentication
 * failure — unknown consumer, wrong secret, revoked — is the same 401.
 */
import { Router, type Request, type Response, type NextFunction } from 'express';
import { parseBasic } from './consumerToken.js';
import { authenticate, type AuthedConsumer } from './consumerService.js';
import { ChallengeConflictError } from '../../../services/certSocle/dnsPort.js';
import { present, cleanup, reportCertificate, OutOfPerimeterError, MalformedError } from './brokerService.js';
import { RateLimitedError } from '../../../services/certSocle/rateLimit.js';

type ConsumerRequest = Request & { consumer?: AuthedConsumer };
export const router = Router();

async function auth(req: ConsumerRequest, res: Response, next: NextFunction) {
  try {
    const creds = parseBasic(req.headers.authorization);
    const consumer = creds ? await authenticate(creds.user, creds.pass) : null;
    if (!consumer) { res.set('WWW-Authenticate', 'Basic realm="cert-broker"').status(401).json({ error: 'Unauthorized' }); return; }
    req.consumer = consumer;
    next();
  } catch (e) {
    console.error('[CertBroker] authentication failed:', (e as Error).message);
    res.status(500).json({ error: 'Authentication failed' });
  }
}

function fail(res: Response, e: unknown, what: string) {
  if (e instanceof OutOfPerimeterError) return res.status(403).json({ error: 'Outside the perimeter of this consumer' });
  if (e instanceof MalformedError) return res.status(400).json({ error: e.message });
  if (e instanceof RateLimitedError) return res.status(429).json({ error: e.message });
  if (e instanceof ChallengeConflictError) return res.status(409).json({ error: e.message }); // lot C2
  console.error(`[CertBroker] ${what} failed:`, (e as Error).message);
  return res.status(502).json({ error: `${what} failed` });
}

router.post('/present', auth, async (req: ConsumerRequest, res) => {
  try { await present(req.consumer!, req.body ?? {}); res.json({ ok: true }); } catch (e) { fail(res, e, 'present'); }
});
router.post('/cleanup', auth, async (req: ConsumerRequest, res) => {
  try { res.json({ ok: true, removed: await cleanup(req.consumer!, req.body ?? {}) }); } catch (e) { fail(res, e, 'cleanup'); }
});
router.post('/certificate', auth, async (req: ConsumerRequest, res) => {
  try { res.status(201).json(await reportCertificate(req.consumer!, (req.body ?? {}).certificate)); } catch (e) { fail(res, e, 'certificate report'); }
});

export default router;
