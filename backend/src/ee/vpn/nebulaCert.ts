// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Thin wrapper around the embedded `nebula-cert` binary (MIT, copied from the pinned
 * official image). Keys only ever live in a private temp dir that is removed afterwards.
 */
import { execFile } from 'child_process';
import { promisify } from 'util';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { NEBULA_CERT_BIN } from './vpnConstants.js';

export type Runner = (args: string[], cwd: string) => Promise<string>;

const execFileP = promisify(execFile);
const defaultRunner: Runner = async (args, cwd) => (await execFileP(NEBULA_CERT_BIN, args, { cwd, timeout: 20_000 })).stdout;

export interface KeyPair { certPem: string; keyPem: string }

async function inTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cd-vpn-'));
  try {
    await fs.chmod(dir, 0o700);
    return await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

const read = (dir: string, f: string) => fs.readFile(path.join(dir, f), 'utf8');

export async function createCa({ name, duration }: { name: string; duration: string }, run: Runner = defaultRunner): Promise<KeyPair> {
  return inTempDir(async (dir) => {
    await run(['ca', '-name', name, '-duration', duration, '-out-crt', 'ca.crt', '-out-key', 'ca.key'], dir);
    return { certPem: await read(dir, 'ca.crt'), keyPem: await read(dir, 'ca.key') };
  });
}

export interface SignInput { name: string; address: string; groups: string[]; duration: string; ca: KeyPair }

export async function signCert(input: SignInput, run: Runner = defaultRunner): Promise<KeyPair> {
  return inTempDir(async (dir) => {
    await fs.writeFile(path.join(dir, 'ca.crt'), input.ca.certPem, { mode: 0o600 });
    await fs.writeFile(path.join(dir, 'ca.key'), input.ca.keyPem, { mode: 0o600 });
    await run(['sign', '-ca-crt', 'ca.crt', '-ca-key', 'ca.key', '-name', input.name, '-networks', input.address,
      '-groups', input.groups.join(','), '-duration', input.duration, '-out-crt', 'node.crt', '-out-key', 'node.key'], dir);
    return { certPem: await read(dir, 'node.crt'), keyPem: await read(dir, 'node.key') };
  });
}

/** A Nebula X25519 PUBLIC key, nothing else (a private key is refused outright — it must never reach CD). */
const PUBLIC_KEY = /^-----BEGIN NEBULA X25519 PUBLIC KEY-----\n[A-Za-z0-9+/]{43}=\n-----END NEBULA X25519 PUBLIC KEY-----\n?$/;
export const isNebulaPublicKey = (pem: string): boolean => !/PRIVATE/i.test(pem) && PUBLIC_KEY.test(pem);

/** Sign a cert for a key pair generated ELSEWHERE (the machine): only its public key comes in (`sign -in-pub`). */
export async function signPublicKey(input: Omit<SignInput, 'ca'> & { ca: KeyPair; publicKeyPem: string }, run: Runner = defaultRunner): Promise<string> {
  if (!isNebulaPublicKey(input.publicKeyPem)) throw new Error('Not a Nebula X25519 public key');
  return inTempDir(async (dir) => {
    await fs.writeFile(path.join(dir, 'ca.crt'), input.ca.certPem, { mode: 0o600 });
    await fs.writeFile(path.join(dir, 'ca.key'), input.ca.keyPem, { mode: 0o600 });
    await fs.writeFile(path.join(dir, 'machine.pub'), input.publicKeyPem, { mode: 0o600 });
    await run(['sign', '-ca-crt', 'ca.crt', '-ca-key', 'ca.key', '-in-pub', 'machine.pub', '-name', input.name, '-networks', input.address,
      '-groups', input.groups.join(','), '-duration', input.duration, '-out-crt', 'node.crt'], dir);
    return read(dir, 'node.crt');
  });
}

export interface CertInfo { fingerprint: string; notAfter: Date }

interface PrintedCert { fingerprint: string; details: { notAfter: string } }

/** `nebula-cert print -json` → fingerprint + expiry. 1.11 prints an ARRAY (a PEM may hold several certs). */
export function parsePrinted(stdout: string): CertInfo {
  const parsed = JSON.parse(stdout) as PrintedCert | PrintedCert[];
  const cert = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!cert?.fingerprint || !cert.details?.notAfter) throw new Error('Unexpected nebula-cert print output');
  return { fingerprint: cert.fingerprint, notAfter: new Date(cert.details.notAfter) };
}

export async function certInfo(certPem: string, run: Runner = defaultRunner): Promise<CertInfo> {
  return inTempDir(async (dir) => {
    await fs.writeFile(path.join(dir, 'c.crt'), certPem);
    return parsePrinted(await run(['print', '-json', '-path', 'c.crt'], dir));
  });
}
