// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings refonte lot 3 — the Certificates sub-sections and their deep-linkable anchors (`/settings/certificates#cert-<key>`). */
export const CERT_SUBSECTIONS = ['emission', 'engine', 'masterTls', 'monitoring', 'consumers'] as const;
export type CertSubsection = typeof CERT_SUBSECTIONS[number];
export const certAnchor = (key: CertSubsection) => `cert-${key}`;
