#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# Release to the public registry (ghcr.io) — run by the MANUAL job publish-ghcr on master.
# The version is backend/package.json's (frontend/package.json must agree). The images are the ones THIS pipeline
# built and pushed to the private registry (:<short sha>), pulled and re-tagged — never rebuilt.
#   :<version> absent on ghcr → pushed, then :latest.
#   :<version> present        → never overwritten (a published version is immutable): :latest only.
# Existence is asked of the registry; only an explicit "not found" means absent — any other error (unauthorized,
# denied, network) fails the job, never read as « absent » (that would overwrite a published version).
# usage: ci/publish-ghcr.sh <private image base> <ghcr image base> <short sha>
set -eu
SRC="${1:?private image base}"; DST="${2:?ghcr image base}"; SHA="${3:?short sha}"

version_of() { sed -n 's/^  "version": "\([^"]*\)",*$/\1/p' "$1" | head -n 1; }
VERSION=$(version_of backend/package.json)
UI_VERSION=$(version_of frontend/package.json)
echo "$VERSION" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$' || { echo "FATAL: backend/package.json version '$VERSION' is not x.y.z"; exit 1; }
[ "$VERSION" = "$UI_VERSION" ] || { echo "FATAL: versions differ — backend $VERSION, frontend $UI_VERSION"; exit 1; }
echo "Release version (package.json): $VERSION"

# 0 = present, 1 = absent, exit = anything else. « Absent » takes two independent answers: the registry's explicit
# not-found to `docker manifest inspect` (the CLI), THEN a `docker pull` by the daemon that fails too — the CLI alone
# was seen answering « no such manifest » for a tag that exists (registry unreachable over TLS).
has_tag() {
  if out=$(docker manifest inspect "$1" 2>&1); then return 0; fi
  echo "$out" | grep -Eqi 'manifest unknown|name unknown|no such manifest' || { echo "FATAL: cannot tell whether $1 exists — $out"; exit 1; }
  if docker pull -q "$1" > /dev/null 2>&1; then echo "FATAL: $1 said absent, yet the daemon pulls it — refusing to overwrite"; exit 1; fi
  return 1
}

# Push and prove it landed (same rule as build-images: a push can exit 0 on a registry error).
push_verified() {
  attempt=1
  while [ "$attempt" -le 3 ]; do
    if docker push "$1" && docker manifest inspect "$1" > /dev/null 2>&1; then echo "pushed and verified: $1"; return 0; fi
    echo "push of $1 not confirmed (attempt $attempt/3)"; attempt=$((attempt + 1)); sleep 5
  done
  echo "FATAL: $1 could not be pushed/verified"; exit 1
}

for name in api ui; do   # cd-certs and vpn-enroll run the api image: no image of their own
  src="$SRC/$name:$SHA"
  docker pull "$src"
  built=$(docker inspect -f '{{ index .Config.Labels "org.opencontainers.image.version" }}' "$src" 2>/dev/null || true)
  [ "$built" = "$VERSION" ] || echo "WARNING: $src carries version label '$built', package.json says $VERSION"
  if has_tag "$DST/$name:$VERSION"; then
    # Which build holds the version, readable from the log (message only — a failure here changes nothing).
    pub="$DST/$name:$VERSION"; digest=unknown; rev=unknown
    if docker pull -q "$pub" > /dev/null 2>&1; then
      digest=$(docker inspect -f '{{ range .RepoDigests }}{{ println . }}{{ end }}' "$pub" | sed -n "s|^$DST/$name@||p" | head -n 1)
      rev=$(docker inspect -f '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$pub" 2> /dev/null || true)
    fi
    echo "$name $VERSION already published on ghcr — ${digest:-unknown} (revision ${rev:-unknown}) — immutable, not pushed again: :latest only"
  else
    docker tag "$src" "$DST/$name:$VERSION"
    push_verified "$DST/$name:$VERSION"
  fi
  docker tag "$src" "$DST/$name:latest"
  push_verified "$DST/$name:latest"
done
echo "ghcr: api + ui at $VERSION (latest = $SHA)"
