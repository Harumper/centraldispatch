// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Containment lot D3 — the uid:gid the API process really runs as. The production image starts as root only
 * for its entrypoint, then drops to 2000:2000 (Traefik's uid) with su-exec — so the container's Config.User is
 * empty while the process is not root. The containers CD creates FROM the API (cd-certs, the VPN relay) and the
 * HA edge's admin socket follow it. Root (the dev image) → null: those specs stay exactly as before.
 */
export function processUser(): string | null {
  const uid = process.getuid?.(); const gid = process.getgid?.();
  return uid === undefined || gid === undefined || uid === 0 ? null : `${uid}:${gid}`;
}

/** The API's group when it is not root, else null. */
export function processGid(): number | null {
  const u = processUser();
  return u ? Number(u.split(':')[1]) : null;
}
