// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * EXP02-ACME — minimal type shim for the untyped-here `acme-client` module
 * (declared in package.json; installed at CI build). Same pattern as ovh.d.ts.
 * Only the surface used by wildcardIssuerPorts.ts is declared.
 */
declare module 'acme-client' {
  export const crypto: {
    createPrivateKey(): Promise<Buffer>;
    createCsr(opts: { commonName: string; altNames?: string[] }): Promise<[Buffer, Buffer]>;
  };
  export interface Challenge {
    type: string;
    [key: string]: unknown;
  }
  export interface Authorization {
    challenges: Challenge[];
    [key: string]: unknown;
  }
  export class Client {
    constructor(opts: { directoryUrl: string; accountKey: Buffer | string; accountUrl?: string });
    createAccount(opts: { termsOfServiceAgreed: boolean; contact?: string[] }): Promise<unknown>;
    getAccountUrl(): string;
    createOrder(opts: { identifiers: Array<{ type: string; value: string }> }): Promise<unknown>;
    getAuthorizations(order: unknown): Promise<Authorization[]>;
    getChallengeKeyAuthorization(challenge: Challenge): Promise<string>;
    completeChallenge(challenge: Challenge): Promise<unknown>;
    waitForValidStatus(challenge: Challenge): Promise<unknown>;
    finalizeOrder(order: unknown, csr: Buffer | string): Promise<unknown>;
    getCertificate(order: unknown): Promise<string>;
  }
}
