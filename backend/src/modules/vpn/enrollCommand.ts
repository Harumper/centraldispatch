// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The one-command enrollment (variant A): a self-contained installer, base64-wrapped so it
 * pastes as ONE line. It installs the pinned Nebula (checksum verified), writes /etc/nebula
 * (0600) and a systemd unit, then joins the VPN. It never calls CentralDispatch back: the
 * machine may not reach it. The private key travels inside — shown once, never stored.
 */
import { NEBULA_VERSION, NEBULA_SHA256 } from './vpnConstants.js';

export interface MachineBundle { name: string; caCert: string; cert: string; key: string; config: string }

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');

export function buildInstallScript(b: MachineBundle): string {
  return `#!/bin/sh
# CentralDispatch VPN — enrollment of "${b.name.replace(/[^A-Za-z0-9._-]/g, '')}" (Nebula ${NEBULA_VERSION})
set -eu
[ "$(id -u)" = 0 ] || { echo "Run as root (sudo)." >&2; exit 1; }
command -v systemctl >/dev/null 2>&1 || { echo "systemd is required." >&2; exit 1; }
case "$(uname -m)" in
  x86_64|amd64) ARCH=amd64; SUM=${NEBULA_SHA256.amd64} ;;
  aarch64|arm64) ARCH=arm64; SUM=${NEBULA_SHA256.arm64} ;;
  *) echo "Unsupported architecture: $(uname -m)" >&2; exit 1 ;;
esac
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
URL="https://github.com/slackhq/nebula/releases/download/v${NEBULA_VERSION}/nebula-linux-$ARCH.tar.gz"
if command -v curl >/dev/null 2>&1; then curl -fsSL -o "$TMP/n.tgz" "$URL"; else wget -qO "$TMP/n.tgz" "$URL"; fi
echo "$SUM  $TMP/n.tgz" | sha256sum -c - >/dev/null || { echo "Checksum mismatch: aborting." >&2; exit 1; }
tar -xzf "$TMP/n.tgz" -C "$TMP" nebula
install -m 0755 "$TMP/nebula" /usr/local/bin/nebula
umask 077
mkdir -p /etc/nebula && chmod 0700 /etc/nebula
echo '${b64(b.caCert)}' | base64 -d > /etc/nebula/ca.crt
echo '${b64(b.cert)}' | base64 -d > /etc/nebula/host.crt
echo '${b64(b.key)}' | base64 -d > /etc/nebula/host.key
echo '${b64(b.config)}' | base64 -d > /etc/nebula/config.yml
chmod 0600 /etc/nebula/*
cat > /etc/systemd/system/nebula.service <<'UNIT'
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
systemctl daemon-reload
systemctl enable --now nebula >/dev/null 2>&1 || systemctl restart nebula
echo "Joined the CentralDispatch VPN (Nebula ${NEBULA_VERSION})."
`;
}

/** One line to paste on the machine (root or sudo). */
export function buildEnrollCommand(b: MachineBundle): string {
  // Root shells without sudo (minimal images) run it directly.
  return `echo '${b64(buildInstallScript(b))}' | base64 -d | { [ "$(id -u)" = 0 ] && sh || sudo sh; }`;
}

/** Shown after a revocation: removes Nebula from the machine (the cert is already refused). */
export const UNINSTALL_COMMAND = 'sudo systemctl disable --now nebula; sudo rm -rf /etc/nebula /usr/local/bin/nebula /etc/systemd/system/nebula.service; sudo systemctl daemon-reload';
