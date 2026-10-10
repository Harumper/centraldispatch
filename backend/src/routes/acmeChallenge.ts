// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * GET /.well-known/acme-challenge/:token — the HTTP-01 answers of CD's own certificate issuer
 * (certificate socle). Anonymous by nature (the ACME server calls it), mounted before the session
 * and the rate limiters (validation comes from several vantage points at once). Answers ONLY a
 * token of an order CD is running; anything else is a plain 404, the same for every miss.
 */
import { Router } from 'express';
import { answerFor } from '../services/certSocle/http01.js';

const router = Router();

router.get('/:token', async (req, res) => {
  try {
    const answer = await answerFor(String(req.params.token));
    if (!answer) return res.status(404).type('text/plain').send('Not found');
    res.type('text/plain').send(answer);
  } catch (error) {
    console.error('[Certs] HTTP-01 answer failed:', (error as Error).message);
    res.status(500).type('text/plain').send('Error');
  }
});

export default router;
