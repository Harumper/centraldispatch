// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * PUBLIC just-in-time enrollment endpoint — the only unauthenticated VPN route. It answers
 * solely for a live window (strong single-use token, 10 min); anything else gets the SAME
 * plain 404 (unknown, expired, used, revoked: no oracle), so outside a window there is no
 * surface. Rate-limited per IP. Mounted at /api/vpn/enroll, behind the UI's HTTPS proxy.
 *   GET /?token=…        → the install script (no secret; consumes nothing)
 *   GET /bundle?token=…  → the machine's cert + key + config, signed now; closes the window
 */
import { Router, type RequestHandler, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import enrollSessions from './enrollSession.js';
import machineService from './machineService.js';
import { buildInstallScript, buildBundle } from './enrollCommand.js';

/** A legit enrollment makes 2 calls (a relaunch a few more); guessing a 256-bit token is hopeless anyway. */
export const enrollLimiter: RequestHandler = rateLimit({
  windowMs: 10 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false,
  message: 'Too many requests\n',
});

function plain(res: Response, status: number, body: string) {
  res.status(status).set({ 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).send(body);
}
const notFound = (res: Response) => plain(res, 404, 'Not found\n');

export function createEnrollRouter({ limiter = enrollLimiter }: { limiter?: RequestHandler } = {}) {
  const router = Router();
  router.use(limiter);

  router.get('/', async (req, res) => {
    try {
      const session = await enrollSessions.live(req.query.token);
      if (!session) return notFound(res);
      plain(res, 200, buildInstallScript({ name: session.meshNode.name, baseUrl: session.baseUrl, token: String(req.query.token) }));
    } catch (e) {
      console.error('[VPN] Enrollment script failed:', (e as Error).message);
      notFound(res);
    }
  });

  router.get('/bundle', async (req, res) => {
    try {
      const session = await enrollSessions.consume(req.query.token);
      if (!session) return notFound(res);
      const files = await machineService.issueBundle(session.meshNode);
      console.log(`[VPN] Machine "${session.meshNode.name}" fetched its certificate (enrollment window closed).`);
      plain(res, 200, buildBundle(files));
    } catch (e) {
      console.error('[VPN] Enrollment bundle failed:', (e as Error).message);
      plain(res, 500, 'Enrollment failed: relaunch it in CentralDispatch.\n');
    }
  });

  return router;
}
