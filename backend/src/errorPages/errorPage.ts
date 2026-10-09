// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The ONE branded error page served for the Traefik instances CentralDispatch manages: CD logo,
 * big status code, one neutral line. Self-contained on purpose — inline CSS, inline logo
 * (data URI), system fonts, no script, no external request: an error page that needs another
 * request can fail too.
 */
export type Lang = 'fr' | 'en';

const MESSAGES: Record<Lang, Record<string, [string, string]>> = {
  en: {
    unknown: ['Site not found', 'No site is served at this address.'],
    404: ['Page not found', 'The page you are looking for does not exist or has moved.'],
    '4xx': ['Request not completed', 'The request could not be completed.'],
    500: ['Server error', 'Something went wrong on our side. Please try again later.'],
    502: ['Service unavailable', 'The service is temporarily unreachable. Please try again in a moment.'],
    503: ['Service unavailable', 'The service is temporarily unavailable. Please try again in a moment.'],
    504: ['Service timeout', 'The service took too long to respond. Please try again in a moment.'],
    '5xx': ['Service error', 'The service ran into a problem. Please try again later.'],
  },
  fr: {
    unknown: ['Site introuvable', "Aucun site n'est servi à cette adresse."],
    404: ['Page introuvable', "La page demandée n'existe pas ou a été déplacée."],
    '4xx': ['Requête non aboutie', "La requête n'a pas pu aboutir."],
    500: ['Erreur du serveur', 'Un problème est survenu de notre côté. Réessayez plus tard.'],
    502: ['Service indisponible', 'Le service est momentanément injoignable. Réessayez dans un instant.'],
    503: ['Service indisponible', 'Le service est momentanément indisponible. Réessayez dans un instant.'],
    504: ['Délai dépassé', 'Le service a mis trop de temps à répondre. Réessayez dans un instant.'],
    '5xx': ['Erreur du service', 'Le service a rencontré un problème. Réessayez plus tard.'],
  },
};

/** A valid HTTP error status (400-599), or null. */
export function parseStatus(raw: string | undefined): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 400 && n <= 599 ? n : null;
}

export function pickLang(acceptLanguage: string | undefined): Lang {
  return /^\s*fr\b/i.test(acceptLanguage ?? '') ? 'fr' : 'en';
}

function message(lang: Lang, status: number | null): [string, string] {
  const m = MESSAGES[lang];
  if (status === null) return m.unknown;
  return m[String(status)] ?? m[status < 500 ? '4xx' : '5xx'];
}

/** `status` null = no site at this address (served as 404). */
export function renderErrorPage({ status, lang, logo }: { status: number | null; lang: Lang; logo: string | null }): string {
  const [title, line] = message(lang, status);
  const code = status ?? 404;
  // the logo is 125 % of its wrapper (sizes in relative units only — see the CSS)
  const img = logo ? `<div class="logo"><img src="${logo}" alt="CentralDispatch"></div>` : '';
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${code} — ${title}</title>
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:1.5rem;background:#111827;color:#f9fafb;font-family:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;text-align:center}
main{max-width:32rem}
/* wrapper: the reference width (relative); the logo is 125 % of it, centred — capped by 64vw so it never exceeds 80vw on a phone */
.logo{width:min(11.25rem,64vw);margin:0 auto 2rem}
.logo img{display:block;width:125%;height:auto;margin-left:-12.5%}
.code{font-size:clamp(4rem,18vw,7rem);font-weight:800;line-height:1;letter-spacing:-.03em;color:#38bdf8;margin:0 0 .5rem}
h1{font-size:1.5rem;font-weight:600;margin:1rem 0 .5rem}
p{margin:0;color:#d1d5db;line-height:1.5}
footer{margin-top:2.5rem;font-size:.8rem;color:#9ca3af}
</style>
</head>
<body>
<main>
${img}
<p class="code">${code}</p>
<h1>${title}</h1>
<p>${line}</p>
<footer>CentralDispatch</footer>
</main>
</body>
</html>
`;
}
