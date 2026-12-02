// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot CM — the suites run the certificate engine in-process (CERT_ENGINE=local), as before the
 * cert-manager container existed; the tests of the cert-manager model unset it explicitly.
 */
process.env.CERT_ENGINE ??= 'local';
