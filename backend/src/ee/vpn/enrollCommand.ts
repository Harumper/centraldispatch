// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Machine-side install pieces of the enrollment script (enrollScript.ts): the pinned Nebula
 * download (checksum verified) and its systemd unit. POSIX sh (dash-safe).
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

/** Shown after a revocation: removes Nebula from the machine (the cert is already refused). */
export const UNINSTALL_COMMAND = 'sudo systemctl disable --now nebula; sudo rm -rf /etc/nebula /usr/local/bin/nebula /etc/systemd/system/nebula.service; sudo systemctl daemon-reload';
