// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Throwaway-identity enrollment script (v2) — POSIX sh (dash-safe), self-contained, pasted by the
 * admin on the machine (no curl to CD: only the VPN UDP endpoint is public). It carries the CA
 * cert, the 10-min throwaway cert + key and the single-use nonce, so it is a secret for those
 * 10 minutes, and worthless after phase 2. Steps: checks (root, systemd, tools, not expired —
 * nothing consumed on failure) → pinned Nebula (checksum) → join with the throwaway (pending
 * config: no inbound at all) → LOCAL key pair → phase 2 to CD's VPN address (public key + nonce
 * → real cert) → real files, then `systemctl restart nebula` (a new VPN address needs a restart).
 */
import { buildMachineConfig } from './machineConfig.js';
import { NEBULA_INSTALL, SYSTEMD_UNIT } from './enrollCommand.js';
import { NEBULA_VERSION } from './vpnConstants.js';
import type { ThrowawayMaterials } from './throwawayService.js';

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');
const put = (content: string, file: string) => `printf '%s' '${b64(content)}' | base64 -d > /etc/nebula/${file}`;
const safe = (s: string, re: RegExp) => s.replace(re, '');

export function buildThrowawayScript(m: ThrowawayMaterials): string {
  const name = safe(m.nodeName, /[^A-Za-z0-9._-]/g);
  const lh = safe(m.lighthouseIp, /[^0-9.]/g);
  const endpoint = safe(m.endpoint, /[^A-Za-z0-9.:-]/g);
  const exp = Math.floor(m.expiresAt.getTime() / 1000);
  const until = m.expiresAt.toISOString().slice(11, 16);
  const relaunch = 'In CentralDispatch, click \\"Relaunch\\" on this backend and paste the new script.';
  return `#!/bin/sh
# CentralDispatch VPN — enrollment of "${name}" (Nebula ${NEBULA_VERSION})
# Contains a short-lived enrollment identity (valid until ${until} UTC, single use): do not share it.
# Your machine's real private key is generated HERE and never leaves this machine.
set -eu
umask 077
fail() { printf 'ERROR: %s\\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || fail "Run this script as root (sudo). Nothing was used: you can run it again until ${until} UTC."
command -v systemctl >/dev/null 2>&1 || fail "systemd is required."
for c in curl tar sha256sum base64 install mktemp; do command -v "$c" >/dev/null 2>&1 || fail "Missing command: $c (nothing was used)."; done
[ "$(date +%s)" -le ${exp + 120} ] || fail "This enrollment script has expired (valid 10 minutes). ${relaunch}"
TMP=$(mktemp -d); PENDING=; STOPPED=; DONE=
cleanup() {
  [ -z "$PENDING" ] || { kill "$PENDING" 2>/dev/null || true; wait "$PENDING" 2>/dev/null || true; }
  rm -rf "$TMP"; rm -f /etc/nebula/enroll.crt /etc/nebula/enroll.key /etc/nebula/enroll.yml
  # a previous Nebula service stopped for the enrollment comes back if the enrollment did not complete
  [ -z "$STOPPED" ] || [ -n "$DONE" ] || systemctl start nebula >/dev/null 2>&1 || true
}
trap cleanup EXIT
trap 'exit 130' INT TERM
${NEBULA_INSTALL}if systemctl is-active --quiet nebula 2>/dev/null; then
  if [ -f /etc/nebula/host.crt ] && "$TMP/nebula-cert" print -json -path /etc/nebula/host.crt 2>/dev/null | grep -q '"name": *"${name}"'; then
    fail "This machine is already enrolled as \\"${name}\\" and its VPN service is running: nothing to do (this script was not used)."
  fi
  systemctl stop nebula; STOPPED=1 # another, older enrollment: replaced below (restored if this one fails)
fi
mkdir -p /etc/nebula && chmod 0700 /etc/nebula
${put(m.caCert, 'ca.crt')}
${put(m.cert, 'enroll.crt')}
${put(m.key, 'enroll.key')}
${put(buildMachineConfig({ lighthouseIp: lh, endpoint, pending: true }), 'enroll.yml')}
echo "Joining the VPN with the enrollment identity (UDP ${endpoint})..."
/usr/local/bin/nebula -config /etc/nebula/enroll.yml </dev/null >"$TMP/pending.log" 2>&1 &
PENDING=$!
DEADLINE=$(( $(date +%s) + 45 ))
until [ "$(curl -s -o /dev/null -w '%{http_code}' --connect-timeout 2 --max-time 3 http://${lh}:${m.enrollPort}/ 2>/dev/null || true)" = 404 ]; do
  kill -0 "$PENDING" 2>/dev/null || { tail -n 5 "$TMP/pending.log" >&2; fail "Nebula stopped (log above)."; }
  [ "$(date +%s)" -lt "$DEADLINE" ] || fail "No answer from CentralDispatch's internal VPN address ${lh} with this script's temporary identity. Either this script was already used or replaced by a relaunch (its identity is then refused): ${relaunch} Or UDP ${endpoint} is not reachable from this machine: check the router port forward, firewall and NAT; nothing was used then, run the script again once fixed (until ${until} UTC)."
  sleep 1
done
"$TMP/nebula-cert" keygen -out-key "$TMP/host.key" -out-pub "$TMP/host.pub"
{ printf '%s\\n' '${safe(m.nonce, /[^A-Za-z0-9_-]/g)}'; cat "$TMP/host.pub"; } > "$TMP/request"
CODE=$(curl -s -o "$TMP/host.crt" -w '%{http_code}' --max-time 30 -H 'Content-Type: text/plain' --data-binary @"$TMP/request" http://${lh}:${m.enrollPort}/phase2 || true)
case "$CODE" in
  200) ;;
  403) fail "This enrollment script was already used, has expired, or was replaced by a relaunch. ${relaunch}" ;;
  000) fail "Lost the connection to CentralDispatch's internal VPN address ${lh} during enrollment. ${relaunch}" ;;
  *) fail "Enrollment refused by CentralDispatch (HTTP $CODE). ${relaunch}" ;;
esac
"$TMP/nebula-cert" verify -ca /etc/nebula/ca.crt -crt "$TMP/host.crt" >/dev/null 2>&1 || fail "The certificate received is not valid for this VPN. ${relaunch}"
kill "$PENDING" 2>/dev/null || true; wait "$PENDING" 2>/dev/null || true; PENDING=
install -m 0600 "$TMP/host.crt" /etc/nebula/host.crt
install -m 0600 "$TMP/host.key" /etc/nebula/host.key
${put(buildMachineConfig({ lighthouseIp: lh, endpoint }), 'config.yml')}
chmod 0600 /etc/nebula/*
${SYSTEMD_UNIT}systemctl daemon-reload
systemctl enable nebula >/dev/null 2>&1
systemctl restart nebula
DONE=1
echo "Joined the CentralDispatch VPN (Nebula ${NEBULA_VERSION}) with this machine's own key."
`;
}

/** The one paste-safe line (the script, base64): run as root through sudo. */
export const buildThrowawayCommand = (script: string) => `printf '%s' '${b64(script)}' | base64 -d | sudo sh`;
