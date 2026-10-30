// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Test helper (lot IA-1a) — a domain's TLS forms as TlsDomainDetail mounts them: ONE draft (useAxisAForm) shown by the
 * Certificate part and the Termination part, saved by ONE bar. `parts` picks which tab(s) to show.
 */
import { useAxisAForm } from '../pages/certificates/useAxisAForm';
import TlsAxisA, { type AxisPart } from '../pages/certificates/TlsAxisA';
import AxisSaveBar from '../pages/certificates/AxisSaveBar';
import type { DomainTls } from '../lib/tlsHouse';

export default function AxisHost({ v, parts = ['certificate', 'termination'] }: { v: DomainTls; parts?: AxisPart[] }) {
  const f = useAxisAForm(v.domain);
  return <>{parts.map((p) => <TlsAxisA key={p} v={v} f={f} part={p} />)}<AxisSaveBar f={f} /></>;
}
