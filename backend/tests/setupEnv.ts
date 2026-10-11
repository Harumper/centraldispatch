/**
 * Lot CM — the suites run the certificate engine in-process (CERT_ENGINE=local), as before the
 * cert-manager container existed; the tests of the cert-manager model unset it explicitly.
 */
process.env.CERT_ENGINE ??= 'local';
