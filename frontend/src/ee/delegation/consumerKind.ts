// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** Lot UI-4a — what machine a certificate consumer is (the identity it was created for). */
import type { CertConsumer } from './delegationApi';

export type ConsumerKind = 'AGENT' | 'DISPATCHER' | 'STANDBY' | 'BROKER';
export const consumerKind = (c: CertConsumer): ConsumerKind => (c.backendId ? 'AGENT' : c.instanceId ? 'DISPATCHER' : c.standbyHost ? 'STANDBY' : 'BROKER');
/** A Dispatcher's identity is CD's own: its perimeter follows the Dispatcher's domains, never edited by hand. */
export const managed = (c: CertConsumer): boolean => !!c.instanceId;
