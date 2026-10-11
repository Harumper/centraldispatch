// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle, lot C1 — one issuance at a time in this process. The daily renewal (03:17),
 * the missing-certificates pass (every 15 min) and the agents' CENTRAL tick can overlap: run in
 * parallel they would race on the rate-limit budget (each checks before the other logs) and on the
 * DNS provider. Serialized here, FIFO; a failure never blocks the queue. Each issuance is bounded
 * (propagation ≤ 3 min, ACME polling bounded), so the queue drains. Another PROCESS (the CLI) is
 * still safe for the TXT: a run only ever withdraws its own values (issuer.ts).
 */
let tail: Promise<unknown> = Promise.resolve();

export function withIssuanceLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = tail.then(fn, fn);
  tail = run.catch(() => undefined);
  return run;
}
