// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Machine-side install pieces of the enrollment script (enrollScript.ts): the pinned Nebula
 * download (checksum verified) and its systemd unit. POSIX sh (dash-safe).
 */
import { NEBULA_VERSION, NEBULA_SHA256 } from './vpnConstants.js';

/** What the enrollment script installs on the machine — the ONE source the uninstall commands derive from. */
export const NEBULA_BIN = '/usr/local/bin/nebula';
export const NEBULA_DIR = '/etc/nebula';
export const NEBULA_UNIT = '/etc/systemd/system/nebula.service';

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
install -m 0755 "$TMP/nebula" ${NEBULA_BIN}
`;

/** The systemd unit of the machine's Nebula. */
export const SYSTEMD_UNIT = `cat > ${NEBULA_UNIT} <<'UNIT'
[Unit]
Description=CentralDispatch VPN (Nebula)
Wants=network-online.target
After=network-online.target

[Service]
ExecStart=${NEBULA_BIN} -config ${NEBULA_DIR}/config.yml
ExecReload=/bin/kill -HUP $MAINPID
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT
`;

/**
 * Removes everything the enrollment script installed (service, unit, binary, /etc/nebula).
 * Shown when a remote backend is deleted or cut — CentralDispatch cannot reach the machine.
 */
export const UNINSTALL_COMMANDS: readonly string[] = [
  'sudo systemctl disable --now nebula',
  `sudo rm -rf ${NEBULA_DIR} ${NEBULA_BIN} ${NEBULA_UNIT}`,
  'sudo systemctl daemon-reload',
];
