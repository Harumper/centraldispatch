import { exec } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';

const execAsync: (command: string) => Promise<{ stdout: string; stderr: string }> = promisify(exec);

// mkcert CA directory
const MKCERT_CA_DIR: string = process.env.MKCERT_CA_DIR || '/root/.local/share/mkcert';

interface MkcertStatus {
  installed: boolean;
  initialized: boolean;
  caRoot?: string;
  error?: string;
}

interface MkcertInitResult {
  success: boolean;
  message: string;
  caRoot?: string;
}

interface CaRootCertificateResult {
  success: boolean;
  certificate: string;
  filename: string;
}

/**
 * Check if mkcert is installed and initialized
 */
export async function checkMkcertStatus(): Promise<MkcertStatus> {
  try {
    const { stdout } = await execAsync('mkcert -CAROOT');
    const caRoot: string = stdout.trim();

    // Check if CA root exists
    try {
      await fs.access(path.join(caRoot, 'rootCA.pem'));
      return { installed: true, initialized: true, caRoot };
    } catch {
      return { installed: true, initialized: false, caRoot };
    }
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return { installed: false, initialized: false, error: errorMessage };
  }
}

/**
 * Initialize mkcert CA (creates root certificate)
 */
export async function initializeMkcert(): Promise<MkcertInitResult> {
  const status: MkcertStatus = await checkMkcertStatus();

  if (!status.installed) {
    throw new Error('mkcert is not installed');
  }

  if (status.initialized) {
    return { success: true, message: 'mkcert already initialized', caRoot: status.caRoot };
  }

  try {
    await execAsync('mkcert -install');
    return { success: true, message: 'mkcert initialized', caRoot: status.caRoot };
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to initialize mkcert: ${errorMessage}`);
  }
}

/**
 * Get the CA root certificate for client installation
 */
export async function getCaRootCertificate(): Promise<CaRootCertificateResult> {
  try {
    const { stdout } = await execAsync('mkcert -CAROOT');
    const caRoot: string = stdout.trim();
    const caPath: string = path.join(caRoot, 'rootCA.pem');

    const cert: string = await fs.readFile(caPath, 'utf-8');
    return {
      success: true,
      certificate: cert,
      filename: 'traefik-manager-ca.pem'
    };
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to get CA root: ${errorMessage}`);
  }
}

/**
 * Check if a domain is suitable for mkcert (local/dev domain)
 */
export function isLocalDomain(domainName: string): boolean {
  const localPatterns: RegExp[] = [
    /\.local$/,
    /\.localhost$/,
    /\.test$/,
    /\.dev$/,
    /\.internal$/,
    /^localhost$/,
    /^(\d{1,3}\.){3}\d{1,3}$/ // IP addresses
  ];

  return localPatterns.some(pattern => pattern.test(domainName));
}
