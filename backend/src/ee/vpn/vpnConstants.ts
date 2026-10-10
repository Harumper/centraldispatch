// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** VPN module (Nebula) — paths, names and lifetimes. Internal term: "mesh"; UI term: "VPN". */

/** Shared volume: the API writes the CD node files here, the Nebula container reads them at /config. */
export const VPN_CONFIG_DIR = process.env.VPN_CONFIG_DIR || '/app/vpn';
/** The Nebula container declared under the compose "vpn" profile (never created by the API). */
export const VPN_CONTAINER = process.env.VPN_CONTAINER_NAME || 'traefik-manager-vpn';
/** The phase-2 relay container (enrollRelay.ts), created by CD next to the VPN node. */
export const VPN_ENROLL_CONTAINER = process.env.VPN_ENROLL_CONTAINER_NAME || 'traefik-manager-vpn-enroll';
/** The VPN node image, pinned by multi-arch digest (the one the API image copies nebula-cert from). */
export const NEBULA_IMAGE = 'nebulaoss/nebula:1.11.2@sha256:355354d65739b74d4e4949e46c67aefb87a5de05593efdd5441782d5a0a18e9f';
/** Host routing table, bind-mounted read-only (/proc/1/net/route) for the range preflight. */
export const HOST_ROUTE_FILE = process.env.VPN_HOST_ROUTE_FILE || '/host/proc/net/route';
export const NEBULA_CERT_BIN = process.env.NEBULA_CERT_BIN || 'nebula-cert';

/** Infra, in the .env (read per call so tests and a restart see the same rule). */
const DEFAULT_LISTEN_PORT = 4242;
function portFromEnv(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const port = Number(raw);
  if (Number.isInteger(port) && port >= 1 && port <= 65535) return port;
  console.error(`[VPN] Invalid ${name}="${raw}" (expected 1-65535) — using ${fallback}.`);
  return fallback;
}
/** UDP port the CD node (lighthouse + relay) listens on — forward it on your router. */
export const listenPort = (): number => portFromEnv('VPN_LISTEN_PORT', DEFAULT_LISTEN_PORT);
/** Port the remote machines dial: the listen port, unless the router remaps another external port to it. */
export const publicPort = (): number => portFromEnv('VPN_PUBLIC_PORT', listenPort());
export const NEBULA_INTERFACE = 'nebula1';
/** 10.88/16: clear of Docker's default pools and of 100.64/10 (Tailscale / CGNAT). */
export const DEFAULT_VPN_CIDR = '10.88.0.0/16';
export const CD_NODE_NAME = 'cd-core';
export const CD_NODE_GROUP = 'cd-core';
export const CA_NAME = 'CentralDispatch VPN CA';
/** 5-year CA (nebula-cert defaults to 1 year), 1-year machine certificates. */
export const CA_DURATION = '43800h';
export const NODE_DURATION = '8760h';

/** Machines outside the local network: their cert group, and the pinned Nebula they install. */
export const MACHINE_GROUP = 'offlan';
/**
 * Throwaway-identity enrollment (v2): a short-lived cert of the pending group joins the mesh
 * over UDP and may reach ONE thing — the phase-2 service on the CD node's VPN address — to
 * trade the machine's PUBLIC key (+ a single-use nonce) for its real cert. CA 5 y > machine 1 y
 * > throwaway 10 min.
 */
export const PENDING_GROUP = 'enroll-pending';
export const ENROLL_PORT = 4243;
export const THROWAWAY_DURATION = '10m';
/** Unix socket the phase-2 service listens on (shared volume with the host-network relay — never a network port). */
export const VPN_ENROLL_SOCKET = process.env.VPN_ENROLL_SOCKET || '/run/vpn-enroll/phase2.sock';
/**
 * Cert broker (lot 4, ee/delegation): the ONE port an ENROLLED machine (offlan group) may reach on the
 * CD node — relayed to the broker's unix socket only, still behind its token and perimeter.
 */
export const BROKER_PORT = 4244;
export const VPN_BROKER_SOCKET = process.env.VPN_BROKER_SOCKET || '/run/vpn-enroll/broker.sock';
/** Written next to the CD node config: where the relay listens (CD VPN address) and whom it accepts (pending pool). */
export const ENROLL_RELAY_FILE = 'enroll-relay.json';
export const NEBULA_VERSION = '1.11.2'; // >= 1.10 required: the CA issues v2 certificates
/** SHA-256 of the official release archives (github.com/slackhq/nebula SHASUM256.txt). */
export const NEBULA_SHA256: Record<'amd64' | 'arm64', string> = {
  amd64: '6140d33f2ec21ce7f6b655b5bc820e93a684d97e51d0ddcf907324b5b28aac1e',
  arm64: '85d10e7bc2d121193c1392a1a919172ded7c413f46e602138281cfa9fa1b0231',
};
