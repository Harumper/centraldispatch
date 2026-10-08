// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * The enrollment script's BLOCK-BY-BLOCK rendering, for pasting into an interactive shell. Same
 * steps and same security as the script (enrollScript.ts), but pasting ANY block — or any single
 * line of it — into ANY shell can never close that shell or end the session:
 *  - no `exit`, no `return` (a top-level `return` closes an interactive dash/ash), no `break`,
 *    no `trap`, no `set -e` / `set -u`;
 *  - every line is guarded: `cd_ok && { command || cd_err "message"; }`. cd_err prints ERROR and
 *    marks the run failed; every following line is then skipped. After an ERROR: cd_enroll_abort;
 *  - state lives in CD_* variables of the dedicated root shell (sudo -s); the pending Nebula runs
 *    in a subshell (no job-control noise), its PID in a file.
 */
import { buildMachineConfig } from './machineConfig.js';
import { SYSTEMD_UNIT, NEBULA_BIN, NEBULA_DIR, NEBULA_UNIT } from './enrollCommand.js';
import { NEBULA_VERSION, NEBULA_SHA256 } from './vpnConstants.js';
import { scriptInputs, put, block, RELAUNCH } from './enrollScript.js';
import type { ThrowawayMaterials } from './throwawayService.js';

/** Run `cmd` only while the run is healthy; on failure, say why (the following lines are then skipped). */
const step = (cmd: string, msg: string) => `cd_ok && { ${cmd} || cd_err "${msg}"; }`;
const ENROLL_FILES = `${NEBULA_DIR}/enroll.crt ${NEBULA_DIR}/enroll.key ${NEBULA_DIR}/enroll.yml`;

const HELPERS = `cd_err() { printf 'ERROR: %s\\n' "$*" >&2; CD_FAILED=1; }
cd_fine() { [ -z "\${CD_FAILED-}" ]; }
cd_ok() { cd_fine && [ -n "\${CD_TMP-}" ] && [ -d "\${CD_TMP-}" ]; }
cd_ready() { cd_ok || printf 'ERROR: %s\\n' "Not ready: run block 1 first in this root shell (sudo -s) — or, after an ERROR, run cd_enroll_abort and start again from block 1." >&2; }
cd_enroll_abort() {
  [ -z "\${CD_PENDING-}" ] || kill "$CD_PENDING" 2>/dev/null
  [ -z "\${CD_TMP-}" ] || rm -rf "$CD_TMP"
  rm -f ${ENROLL_FILES}
  [ -z "\${CD_STOPPED-}" ] || [ -n "\${CD_DONE-}" ] || systemctl start nebula >/dev/null 2>&1
  [ -z "\${CD_UMASK-}" ] || umask "$CD_UMASK"
  CD_TMP=; CD_FAILED=; CD_STOPPED=; CD_DONE=; CD_UMASK=; CD_PENDING=
  echo "Enrollment state cleaned up: start again from block 1 if you wish."
}`;

function preflight(name: string, exp: number): string {
  return `${HELPERS}
[ -z "\${CD_TMP-}" ] || cd_enroll_abort >/dev/null
CD_FAILED=; CD_STOPPED=; CD_DONE=; CD_PENDING=
[ "$(id -u)" = 0 ] || cd_err "Not root: open a dedicated root shell with \\"sudo -s\\" and paste the blocks there (nothing was used)."
cd_fine && { command -v systemctl >/dev/null 2>&1 || cd_err "systemd is required."; }
for c in curl tar sha256sum base64 install mktemp; do cd_fine && { command -v "$c" >/dev/null 2>&1 || cd_err "Missing command: $c (nothing was used)."; }; done
cd_fine && { [ "$(date +%s)" -le ${exp + 120} ] || cd_err "This enrollment script has expired (valid 10 minutes). ${RELAUNCH}"; }
cd_fine && { CD_UMASK=$(umask); umask 077; CD_TMP=$(mktemp -d) || cd_err "Could not create a temporary directory."; }
cd_ok && echo "Block 1 OK: preflight passed (enrolling \\"${name}\\")."`;
}

function steps(m: ThrowawayMaterials): Array<[string, string]> {
  const { name, lh, endpoint, nonce, port, until } = scriptInputs(m);
  const url = `http://${lh}:${port}`;
  return [
    [`Install Nebula ${NEBULA_VERSION} (pinned version, checksum verified)`, `cd_ready
cd_ok && case "$(uname -m)" in
  x86_64|amd64) CD_ARCH=amd64; CD_SUM=${NEBULA_SHA256.amd64} ;;
  aarch64|arm64) CD_ARCH=arm64; CD_SUM=${NEBULA_SHA256.arm64} ;;
  *) cd_err "Unsupported architecture: $(uname -m)" ;;
esac
${step(`curl -fsSL -o "$CD_TMP/n.tgz" "https://github.com/slackhq/nebula/releases/download/v${NEBULA_VERSION}/nebula-linux-$CD_ARCH.tar.gz"`, "Could not download Nebula from github.com (check this machine's Internet access).")}
${step('echo "$CD_SUM  $CD_TMP/n.tgz" | sha256sum -c - >/dev/null 2>&1', 'Checksum mismatch on the Nebula download: aborting (nothing installed).')}
${step('tar -xzf "$CD_TMP/n.tgz" -C "$CD_TMP" nebula nebula-cert', 'Could not unpack the Nebula archive.')}
${step(`install -m 0755 "$CD_TMP/nebula" ${NEBULA_BIN}`, `Could not install ${NEBULA_BIN}.`)}
cd_ok && echo "Block 2 OK: Nebula installed."`],
    ['Certificates and config of the TEMPORARY identity (base64)', `cd_ready
${step(`mkdir -p ${NEBULA_DIR} && chmod 0700 ${NEBULA_DIR}`, `Could not create ${NEBULA_DIR}.`)}
# VPN authority certificate (public)
${step(put(m.caCert, 'ca.crt'), 'Could not write ca.crt.')}
# temporary certificate (group enroll-pending, 10 min)
${step(put(m.cert, 'enroll.crt'), 'Could not write enroll.crt.')}
# temporary private key (revoked as soon as it is used)
${step(put(m.key, 'enroll.key'), 'Could not write enroll.key.')}
# pending config: dials CentralDispatch, accepts NO inbound connection
${step(put(buildMachineConfig({ lighthouseIp: lh, endpoint, pending: true }), 'enroll.yml'), 'Could not write enroll.yml.')}
cd_ok && echo "Block 3 OK: temporary identity written."`],
    ['Join the VPN with the temporary identity (UDP)', `cd_ready
if cd_ok && systemctl is-active --quiet nebula 2>/dev/null; then
  if [ -f ${NEBULA_DIR}/host.crt ] && "$CD_TMP/nebula-cert" print -json -path ${NEBULA_DIR}/host.crt 2>/dev/null | grep -q '"name": *"${name}"'; then
    cd_err "This machine is already enrolled as \\"${name}\\" and its VPN service is running: nothing to do (this script was not used)."
  fi
  ${step('systemctl stop nebula && CD_STOPPED=1', 'Could not stop the running Nebula service.')}
fi
cd_ok && echo "Joining the VPN with the enrollment identity (UDP ${endpoint})..."
cd_ok && { ( ${NEBULA_BIN} -config ${NEBULA_DIR}/enroll.yml </dev/null >"$CD_TMP/pending.log" 2>&1 & echo $! > "$CD_TMP/pending.pid" ); CD_PENDING=$(cat "$CD_TMP/pending.pid"); }
CD_DEADLINE=$(( $(date +%s) + 45 ))
while cd_ok && [ "$(curl -s -o /dev/null -w '%{http_code}' --connect-timeout 2 --max-time 3 ${url}/ 2>/dev/null)" != 404 ]; do
  kill -0 "$CD_PENDING" 2>/dev/null || { tail -n 5 "$CD_TMP/pending.log" >&2; cd_err "Nebula stopped (log above)."; }
  ${step('[ "$(date +%s)" -lt "$CD_DEADLINE" ]', `No answer from CentralDispatch's internal VPN address ${lh} with this script's temporary identity. Either it was already used or replaced by a relaunch (its identity is then refused): ${RELAUNCH} Or UDP ${endpoint} is not reachable from this machine: check the router port forward, firewall and NAT; nothing was used then (run cd_enroll_abort, fix it, start again from block 1 until ${until} UTC).`)}
  cd_ok && sleep 1
done
cd_ok && echo "Block 4 OK: joined with the temporary identity."`],
    ["Generate the machine's real key pair, LOCALLY", `cd_ready
${step('"$CD_TMP/nebula-cert" keygen -out-key "$CD_TMP/host.key" -out-pub "$CD_TMP/host.pub"', 'Could not generate the key pair.')}
cd_ok && echo "Block 5 OK: key pair generated on this machine."`],
    ['Phase 2: public key + one-time code → real certificate', `cd_ready
${step(`{ printf '%s\\n' '${nonce}'; cat "$CD_TMP/host.pub"; } > "$CD_TMP/request"`, 'Could not prepare the request.')}
cd_ok && CD_CODE=$(curl -s -o "$CD_TMP/host.crt" -w '%{http_code}' --max-time 30 -H 'Content-Type: text/plain' --data-binary @"$CD_TMP/request" ${url}/phase2)
cd_ok && case "$CD_CODE" in
  200) ;;
  403) cd_err "This enrollment script was already used, has expired, or was replaced by a relaunch. ${RELAUNCH}" ;;
  000) cd_err "Lost the connection to CentralDispatch's internal VPN address ${lh} during enrollment. ${RELAUNCH}" ;;
  *) cd_err "Enrollment refused by CentralDispatch (HTTP $CD_CODE). ${RELAUNCH}" ;;
esac
${step(`"$CD_TMP/nebula-cert" verify -ca ${NEBULA_DIR}/ca.crt -crt "$CD_TMP/host.crt" >/dev/null 2>&1`, `The certificate received is not valid for this VPN. ${RELAUNCH}`)}
cd_ok && echo "Block 6 OK: real certificate received."`],
    ['Switch to the real certificate (systemctl restart: a new VPN address needs a restart)', `cd_ready
cd_ok && { kill "$CD_PENDING" 2>/dev/null; CD_PENDING=; }
${step(`install -m 0600 "$CD_TMP/host.crt" ${NEBULA_DIR}/host.crt && install -m 0600 "$CD_TMP/host.key" ${NEBULA_DIR}/host.key`, 'Could not install the certificate and key.')}
# real config: accepts connections from CentralDispatch only
${step(put(buildMachineConfig({ lighthouseIp: lh, endpoint }), 'config.yml'), 'Could not write config.yml.')}
cd_ok && chmod 0600 ${NEBULA_DIR}/*
cd_ok && ${SYSTEMD_UNIT}${step(`[ -s ${NEBULA_UNIT} ]`, `Could not write ${NEBULA_UNIT}.`)}
${step('systemctl daemon-reload && systemctl enable nebula >/dev/null 2>&1 && systemctl restart nebula', 'Could not start the Nebula service (journalctl -u nebula).')}
cd_ok && CD_DONE=1
cd_ok && echo "Block 7 OK: running on the real certificate."`],
    ['Done: remove the temporary files', `cd_ready
cd_ok && { rm -rf "$CD_TMP"; rm -f ${ENROLL_FILES}; umask "$CD_UMASK"; CD_TMP=; CD_STOPPED=; CD_DONE=; CD_UMASK=; \\
  echo "Joined the CentralDispatch VPN (Nebula ${NEBULA_VERSION}) with this machine's own key."; }`],
  ];
}

export function buildThrowawayBlocks(m: ThrowawayMaterials): string {
  const { name, exp, until } = scriptInputs(m);
  return `# CentralDispatch VPN — enrollment of "${name}", BLOCK BY BLOCK (valid until ${until} UTC, single use)
# 0. FIRST open a dedicated root shell:  sudo -s   — then paste blocks 1 to 8, in order, into THAT shell.
#    Each block ends with "Block N OK". On an ERROR, stop there: your shell stays open; run
#    cd_enroll_abort, then start again from block 1. It contains a temporary VPN identity: do not share it.

${block(1, 'Preflight: root, systemd, tools, expiry (a failure here uses nothing)')}
${preflight(name, exp)}

${steps(m).map(([title, body], i) => `${block(i + 2, title)}\n${body}`).join('\n\n')}
`;
}
