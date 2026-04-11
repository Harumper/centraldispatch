import type { Service, ServiceBackend } from '../types/models';

/** Build a displayable URL from a junction (host from Backend + port/protocol from junction). */
export function junctionUrl(j: ServiceBackend): string {
  const host = j.backend?.host || '?';
  return `${j.protocol}://${host}:${j.port}`;
}

/** Get the primary backend URL for a Service (first junction, or legacy host:port). */
export function primaryBackendUrl(service: Service): string {
  if (service.backends && service.backends.length > 0) {
    return junctionUrl(service.backends[0]);
  }
  if (service.host) {
    return `${service.protocol || 'http'}://${service.host}:${service.port || 80}`;
  }
  return '';
}
