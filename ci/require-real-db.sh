#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# Lot C6 — the real-database suites must RUN in CI, never be skipped in silence. Run at the start of a
# test job: fails loudly when a database URL its edition needs is unset.
#   full edition (backend/src/ee present): CERTS_DB_URL AND DELEGATION_DB_URL (the ee suites: BOLA,
#                UI-4a/4b…) — the same database is fine (lot C5's lock).
#   core edition (no backend/src/ee):      CERTS_DB_URL (the certificate socle's suites).
# The second net is per suite: REQUIRE_REAL_DB=1 makes describeRealDb fail a suite whose URL is missing.
set -eu
edition="${1:?usage: ci/require-real-db.sh full|core}"
fail() { echo "############################################################" >&2; echo "ERROR (lot C6): $1" >&2; echo "The real-database suites would be SKIPPED and the job green anyway — refused." >&2; echo "############################################################" >&2; exit 1; }
case "$edition" in
  full) [ -d backend/src/ee ] || fail "full-edition job without backend/src/ee"; need="CERTS_DB_URL DELEGATION_DB_URL" ;;
  core) [ ! -d backend/src/ee ] || fail "core job still carries backend/src/ee"; need="CERTS_DB_URL" ;;
  *) fail "unknown edition '$edition' (full|core)" ;;
esac
[ "${REQUIRE_REAL_DB:-}" = "1" ] || fail "REQUIRE_REAL_DB is not 1 (a suite without its URL would be skipped instead of failing)"
for v in $need; do
  eval "val=\${$v:-}"
  [ -n "$val" ] || fail "$v is not set"
done
echo "real-database suites required ($edition edition): $need set, REQUIRE_REAL_DB=1"
