// SPDX-License-Identifier: AGPL-3.0-or-later
/** @type {import('jest').Config} */
export default {
  testEnvironment: 'node',
  extensionsToTreatAsEsm: ['.ts'],
  transform: {
    // Force ESM emit. Without an explicit module/target here ts-jest fell back
    // to CommonJS, which (a) made `require()` choke on ESM-only deps like
    // openid-client ("unexpected token 'import'"), (b) rejected top-level await
    // (TS1378), and (c) silently disabled jest.unstable_mockModule (ESM-only).
    '^.+\\.ts$': ['ts-jest', {
      useESM: true,
      tsconfig: 'tsconfig.test.json',
    }],
  },
  moduleNameMapper: {
    // openid-client is ESM-only and jest can't load it here. No test drives the
    // real OIDC flow, so map it to a throwing stub (see tests/__mocks__).
    '^openid-client$': '<rootDir>/tests/__mocks__/openid-client.ts',
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  testMatch: ['**/tests/**/*.test.ts'],
  setupFiles: ['<rootDir>/tests/setupEnv.ts'], // lot CM: the certificate engine in-process for the suites
  testPathIgnorePatterns: ['/node_modules/', '/dist/'],
};
