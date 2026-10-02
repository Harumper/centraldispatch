// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Routes that may reach Traefik: enabled AND attached to a non-archived service.
 * A route whose service was deleted (serviceId NULL, formerly left by SET NULL) or
 * archived is a ghost pointing at a dead target — never loaded for generation.
 * Used for the instance's own domains and the children's (Master routing skips a
 * domain whose only routes are ghosts).
 */
export const LIVE_ROUTE_WHERE = { enabled: true, serviceId: { not: null }, service: { archivedAt: null } } as const;
