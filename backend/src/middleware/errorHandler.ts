// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Last-resort Express error handler. An unexpected 500 answers a GENERIC message: the
 * real error (message + stack) goes to the server logs only, never to the client —
 * err.message can carry paths, hostnames or library internals. Errors thrown with an
 * explicit 4xx status keep their message (they are written for the user); the usual
 * intentional 4xx (res.status().json()) never reach this handler at all. In development
 * the detail and stack are returned to keep debugging easy.
 */
import type { Request, Response, NextFunction } from 'express';

export function errorHandler(err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction): void {
  console.error('Error:', err);
  const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
  const dev = process.env.NODE_ENV === 'development';
  const expose = status < 500 || dev;
  res.status(status).json({
    error: expose ? (err.message || 'Internal server error') : 'Internal server error',
    ...(dev && { stack: err.stack }),
  });
}
