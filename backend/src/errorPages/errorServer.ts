// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The error-page server — a standalone process in the « ‹master›-errors » container CentralDispatch
 * runs next to each Master (errorPagesContainer.ts), reachable only on the instance's control
 * networks. Traefik asks for /__cd_error/{status} (errors middleware) and the page comes back WITH
 * that status; anything else (the catch-all of an unknown site) is a 404 « site not found ».
 * No dependency, no state, nothing but this page.
 */
import http from 'http';
import { readFileSync } from 'fs';
import path from 'path';
import { renderErrorPage, parseStatus, pickLang } from './errorPage.js';

export const ERROR_PAGES_PORT = 8080;
export const ERROR_PATH = '/__cd_error/';

function loadLogo(): string | null {
  try {
    return `data:image/png;base64,${readFileSync(path.join(process.cwd(), 'assets', 'cd-error-logo.png')).toString('base64')}`;
  } catch {
    return null; // the page stays correct without it
  }
}

export function createErrorHandler(logo: string | null) {
  return (req: http.IncomingMessage, res: http.ServerResponse) => {
    const url = req.url ?? '/';
    const status = url.startsWith(ERROR_PATH) ? parseStatus(url.slice(ERROR_PATH.length).split(/[/?#]/)[0]) : null;
    const body = renderErrorPage({ status, lang: pickLang(req.headers['accept-language']), logo });
    res.writeHead(status ?? 404, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'",
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
}

if (process.argv[1] && path.basename(process.argv[1]).startsWith('errorServer')) {
  http.createServer(createErrorHandler(loadLogo())).listen(ERROR_PAGES_PORT, () => console.log(`[ErrorPages] Serving on :${ERROR_PAGES_PORT}`));
}
