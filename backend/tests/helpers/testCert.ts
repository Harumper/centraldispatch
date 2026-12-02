// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * A self-signed test certificate (public part only — no private key is committed), with FIXED
 * dates so the store's parsing is checked against known values. SANs: a.example.test, *.a.example.test.
 * Generated with: openssl req -x509 -newkey ec … -not_before 20260101000000Z -not_after 20260401000000Z
 */
export const TEST_CERT_PEM = `-----BEGIN CERTIFICATE-----
MIIBtjCCAVugAwIBAgIUIbh2P72YqEf6q/xurCS0O4NN/8MwCgYIKoZIzj0EAwIw
GTEXMBUGA1UEAwwOYS5leGFtcGxlLnRlc3QwHhcNMjYwMTAxMDAwMDAwWhcNMjYw
NDAxMDAwMDAwWjAZMRcwFQYDVQQDDA5hLmV4YW1wbGUudGVzdDBZMBMGByqGSM49
AgEGCCqGSM49AwEHA0IABOJZ9/riP9BRYrEh+hd5Ua/BsTjqEoKUIvVntyaxYony
ZAgf6xf2lfgiPXThBFQliQjMRapt4PP9+ZVTwsWgbX2jgYAwfjAdBgNVHQ4EFgQU
VAhSWvxFx5L6KpCNJ6Mxx0lcS5UwHwYDVR0jBBgwFoAUVAhSWvxFx5L6KpCNJ6Mx
x0lcS5UwDwYDVR0TAQH/BAUwAwEB/zArBgNVHREEJDAigg5hLmV4YW1wbGUudGVz
dIIQKi5hLmV4YW1wbGUudGVzdDAKBggqhkjOPQQDAgNJADBGAiEAxEVPnNmHpHck
8IeXIek5RpTqLUekOTtXs4oBv0gVQvMCIQDDZR0wOI1sNd1Rdyt+el2YigZ+xerH
Lasbd3O9Vjet2w==
-----END CERTIFICATE-----
`;
export const TEST_CERT_FINGERPRINT = 'ece022b57880b8ee089a8af42c87908f06b8be48f566d5f97a9b59d7adf1bf43';
export const TEST_CERT_NOT_BEFORE = '2026-01-01T00:00:00.000Z';
export const TEST_CERT_NOT_AFTER = '2026-04-01T00:00:00.000Z';

/** The same names, valid until 2036 (public part only) — for code that refuses an expired certificate. */
export const TEST_CERT_LONG_PEM = `-----BEGIN CERTIFICATE-----
MIIBtDCCAVugAwIBAgIUVqPCHb1PAIq60K3Xn+i0wom1tsUwCgYIKoZIzj0EAwIw
GTEXMBUGA1UEAwwOYS5leGFtcGxlLnRlc3QwHhcNMjYwMTAxMDAwMDAwWhcNMzYw
MTAxMDAwMDAwWjAZMRcwFQYDVQQDDA5hLmV4YW1wbGUudGVzdDBZMBMGByqGSM49
AgEGCCqGSM49AwEHA0IABIhGZhD84apDlLMoN48Qj1L3/FbN66smhK2YcKfqV4zl
nHWBf8aChzPqJf6I14CgdmhUGfKdGndC1vgxAyz8582jgYAwfjAdBgNVHQ4EFgQU
gYP0ALxbeAZrFDmHgrrte4JzvmUwHwYDVR0jBBgwFoAUgYP0ALxbeAZrFDmHgrrt
e4JzvmUwDwYDVR0TAQH/BAUwAwEB/zArBgNVHREEJDAigg5hLmV4YW1wbGUudGVz
dIIQKi5hLmV4YW1wbGUudGVzdDAKBggqhkjOPQQDAgNHADBEAiBByoOkouUQSSka
GVhd0u299sJrj8+S2yybb3wIVLCjegIgIVjCF50l+CRtLvSpt8GNDPGmAD04/+/E
238MJfzg3/U=
-----END CERTIFICATE-----
`;
