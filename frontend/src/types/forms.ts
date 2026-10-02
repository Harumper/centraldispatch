// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  TransportProtocol,
  RoutingMode,
} from './models';

export interface EntryPointFormData {
  name: string;
  port: number | '';
  transport: TransportProtocol;
  routingMode: RoutingMode;
  tlsEnabled: boolean;
  certResolver: string;
  proxyProtocol: boolean;
  forwardedHeaders: boolean;
  readTimeoutSec: number | '';
  writeTimeoutSec: number | '';
  idleTimeoutSec: number | '';
  description: string;
}
