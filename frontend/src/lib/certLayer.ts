// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-3a — the certificate layer of the canvas, PURE part: for a domain block, who holds the key
 * of the certificate it is served with (the « key location », read without selecting anything) and
 * where its TLS ends — from what the canvas already has (the domain's tlsTermination /
 * tlsTerminationActive / dispatcherCustody, the Master's TLS source from the cert-manager's health),
 * never from a live probe.
 */
export type Termination = 'MASTER' | 'DISPATCHER';
/** CD: CentralDispatch holds it (encrypted; cert-manager issued) — MASTER_ACME: the Master's own acme.json — DISPATCHER: the Dispatcher's (isolated, never transits). */
export type KeyHolder = 'CD' | 'MASTER_ACME' | 'DISPATCHER';

export interface DomainCertFields {
  certificateType?: string | null;
  tlsTermination?: Termination | null;
  tlsTerminationActive?: Termination | null;
  dispatcherCustody?: 'CENTRAL' | 'ISOLATED' | null;
}

export interface CertLayerMark {
  /** Where TLS ends now (what serves the certificate). */
  terminates: Termination;
  /** The wish, when a handover is under way (wish ≠ now), else null. */
  handoverTo: Termination | null;
  holder: KeyHolder;
  central: boolean;
}

/** The layer's reading of a domain, or null when it serves no Let's Encrypt certificate. */
export function certLayerMark(d: DomainCertFields, masterTlsSource: string | null | undefined): CertLayerMark | null {
  if (d.certificateType !== 'LETSENCRYPT') return null;
  const wish = d.tlsTermination ?? 'MASTER';
  const terminates = d.tlsTerminationActive ?? wish;
  const handoverTo = wish !== terminates ? wish : null;
  if (terminates === 'DISPATCHER') {
    const central = d.dispatcherCustody === 'CENTRAL';
    return { terminates, handoverTo, holder: central ? 'CD' : 'DISPATCHER', central };
  }
  const central = masterTlsSource === 'CD_FILES';
  return { terminates, handoverTo, holder: central ? 'CD' : 'MASTER_ACME', central };
}
