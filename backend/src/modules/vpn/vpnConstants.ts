// SPDX-License-Identifier: AGPL-3.0-or-later
/** VPN module (Nebula) — paths, names and lifetimes. Internal term: "mesh"; UI term: "VPN". */

/** Shared volume: the API writes the CD node files here, the Nebula container reads them at /config. */
export const VPN_CONFIG_DIR = process.env.VPN_CONFIG_DIR || '/app/vpn';
/** The Nebula container declared under the compose "vpn" profile (never created by the API). */
export const VPN_CONTAINER = process.env.VPN_CONTAINER_NAME || 'traefik-manager-vpn';
/** Host routing table, bind-mounted read-only (/proc/1/net/route) for the range preflight. */
export const HOST_ROUTE_FILE = process.env.VPN_HOST_ROUTE_FILE || '/host/proc/net/route';
export const NEBULA_CERT_BIN = process.env.NEBULA_CERT_BIN || 'nebula-cert';

export const NEBULA_LISTEN_PORT = 4242;
export const NEBULA_INTERFACE = 'nebula1';
/** 10.88/16: clear of Docker's default pools and of 100.64/10 (Tailscale / CGNAT). */
export const DEFAULT_VPN_CIDR = '10.88.0.0/16';
export const CD_NODE_NAME = 'cd-core';
export const CD_NODE_GROUP = 'cd-core';
export const CA_NAME = 'CentralDispatch VPN CA';
/** 5-year CA (nebula-cert defaults to 1 year), 1-year machine certificates. */
export const CA_DURATION = '43800h';
export const NODE_DURATION = '8760h';
