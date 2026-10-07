// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Just-in-time enrollment. The admin pastes ONE short line:
 *   curl -fsSL "<CD>/api/vpn/enroll?token=<token>" | sh
 * The link serves the install script below — POSIX sh (dash-safe), NO secret in it, and
 * fetching it consumes nothing. The script checks root/systemd/arch, installs the pinned
 * Nebula (checksum verified), and only THEN fetches the bundle (CA cert, the machine's cert
 * and key, config), which closes the single-use session. The key is signed for that fetch
 * and never stored, so a failed prerequisite never burns the link.
 */
import { NEBULA_VERSION, NEBULA_SHA256 } from './vpnConstants.js';

/**
 * Pinned Nebula download + checksum, then install (needs \`fail\` and \`$TMP\`). nebula-cert stays in
 * $TMP: the throwaway enrollment uses it once, for the LOCAL key pair.
 */
export const NEBULA_INSTALL = `case "$(uname -m)" in
  x86_64|amd64) ARCH=amd64; SUM=${NEBULA_SHA256.amd64} ;;
  aarch64|arm64) ARCH=arm64; SUM=${NEBULA_SHA256.arm64} ;;
  *) fail "Unsupported architecture: $(uname -m)" ;;
esac
curl -fsSL -o "$TMP/n.tgz" "https://github.com/slackhq/nebula/releases/download/v${NEBULA_VERSION}/nebula-linux-$ARCH.tar.gz" \\
  || fail "Could not download Nebula from github.com (check this machine's Internet access)."
echo "$SUM  $TMP/n.tgz" | sha256sum -c - >/dev/null 2>&1 || fail "Checksum mismatch on the Nebula download: aborting (nothing installed)."
tar -xzf "$TMP/n.tgz" -C "$TMP" nebula nebula-cert
install -m 0755 "$TMP/nebula" /usr/local/bin/nebula
`;

/** The systemd unit of the machine's Nebula. */
export const SYSTEMD_UNIT = `cat > /etc/systemd/system/nebula.service <<'UNIT'
[Unit]
Description=CentralDispatch VPN (Nebula)
Wants=network-online.target
After=network-online.target

[Service]
ExecStart=/usr/local/bin/nebula -config /etc/nebula/config.yml
ExecReload=/bin/kill -HUP $MAINPID
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT
`;

export interface MachineFiles { caCert: string; cert: string; key: string; config: string }

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');
/** Only URL-safe characters ever reach the script (base URL is admin-side, token is base64url). */
const shellSafe = (s: string) => s.replace(/[^A-Za-z0-9._~:/?#=&%+-]/g, '');

export const enrollUrl = (baseUrl: string, token: string) => `${shellSafe(baseUrl)}/api/vpn/enroll?token=${shellSafe(token)}`;
const bundleUrl = (baseUrl: string, token: string) => `${shellSafe(baseUrl)}/api/vpn/enroll/bundle?token=${shellSafe(token)}`;

/** The one line to paste on the machine. */
export const buildEnrollCommand = (baseUrl: string, token: string) => `curl -fsSL "${enrollUrl(baseUrl, token)}" | sh`;

export function buildInstallScript({ name, baseUrl, token }: { name: string; baseUrl: string; token: string }): string {
  return `#!/bin/sh
# CentralDispatch VPN — enrollment of "${name.replace(/[^A-Za-z0-9._-]/g, '')}" (Nebula ${NEBULA_VERSION})
# No secret in this script: the machine's certificate and key are fetched at the very end,
# once, from a single-use link valid 10 minutes.
set -eu
fail() { echo "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || fail "Run as root: curl -fsSL \\"${enrollUrl(baseUrl, token)}\\" | sudo sh"
command -v systemctl >/dev/null 2>&1 || fail "systemd is required."
for c in curl tar sha256sum base64 install; do command -v "$c" >/dev/null 2>&1 || fail "Missing command: $c"; done
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
${NEBULA_INSTALL}umask 077
mkdir -p /etc/nebula && chmod 0700 /etc/nebula
curl -fsSL -o "$TMP/bundle.sh" "${bundleUrl(baseUrl, token)}" \\
  || fail "Could not fetch the certificate: the link has expired or was already used. Relaunch the enrollment in CentralDispatch."
sh "$TMP/bundle.sh"
chmod 0600 /etc/nebula/*
${SYSTEMD_UNIT}systemctl daemon-reload
systemctl enable --now nebula >/dev/null 2>&1 || systemctl restart nebula
echo "Joined the CentralDispatch VPN (Nebula ${NEBULA_VERSION})."
`;
}

/** Served once, to the install script: writes the machine's files (base64 → no quoting concern). */
export function buildBundle(f: MachineFiles): string {
  const put = (content: string, file: string) => `printf '%s' '${b64(content)}' | base64 -d > /etc/nebula/${file}`;
  return ['set -eu', put(f.caCert, 'ca.crt'), put(f.cert, 'host.crt'), put(f.key, 'host.key'), put(f.config, 'config.yml'), ''].join('\n');
}

/** Shown after a revocation: removes Nebula from the machine (the cert is already refused). */
export const UNINSTALL_COMMAND = 'sudo systemctl disable --now nebula; sudo rm -rf /etc/nebula /usr/local/bin/nebula /etc/systemd/system/nebula.service; sudo systemctl daemon-reload';
