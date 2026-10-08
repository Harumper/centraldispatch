// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Shared service form validation (creation page and detail-page sections).
 *
 * Front-side Zod mirror of the backend contracts (backend/src/schemas/common.ts,
 * service.ts, route.ts), split into GROUPS so a wizard can validate one step at
 * a time and the detail page can validate the group of the section being saved.
 * Catching these before the request is what removes the generic
 * "Invalid request body" 400s the forms produce today.
 */
import { z } from 'zod';
import { LOAD_BALANCER_STRATEGIES } from '../types/models';
import { isValidBackendRow, parseTags } from './serviceFormModel';
import type { ServiceFormValues } from './serviceFormModel';

// --- primitives, same rules as backend common.ts ---
const Identifier = z.string().min(1, 'required').max(120).regex(/^[\w\-.@ ]+$/, 'letters, digits, _ - . @ and spaces only');
const Host = z.string().min(1).max(253).regex(/^[a-zA-Z0-9]([a-zA-Z0-9\-.:]*[a-zA-Z0-9])?$/, 'hostname or IP');
const Port = z.number().int().min(1).max(65535);
const Duration = z.string().regex(/^\d+(ns|us|µs|ms|s|m|h)$/, 'like "10s", "500ms" or "2m"');
const PathPrefix = z.string().min(1).max(512).regex(/^\/[A-Za-z0-9/_\-.~%]*$/, 'must start with / and use URL path characters')
  .refine(v => !v.includes('..'), 'must not contain ".."');
const Tag = z.string().min(1).max(40).regex(/^[\p{L}\p{N}\-._]+$/u, 'letters, digits, - . _ only');
const Subdomain = z.preprocess(
  v => (v === '' ? '@' : v),
  z.string().min(1).max(253).regex(
    /^(@|\*|(\*\.)?[a-zA-Z0-9_]([a-zA-Z0-9_-]{0,61}[a-zA-Z0-9_])?(\.[a-zA-Z0-9_]([a-zA-Z0-9_-]{0,61}[a-zA-Z0-9_])?)*)$/,
    'use @ for the root, or a valid label like api or *.dev'
  )
);
const emptyOr = <T extends z.ZodTypeAny>(inner: T) => z.union([z.literal(''), inner]);

export const Protocol = z.enum(['http', 'https', 'h2c', 'tcp', 'udp']);
export const ServiceKind = z.enum(['HTTP', 'TCP', 'UDP']);
export const RouteKind = z.enum(['HTTP', 'TCP', 'UDP']);
export const HealthCheckMethod = z.enum(['TCP', 'HEAD', 'GET', 'ICMP', 'NONE']);
export const Environment = emptyOr(z.enum(['production', 'staging', 'development', 'testing']).or(z.string().max(40)));

// --- groups ---
export const identitySchema = z.object({
  name: Identifier,
  description: z.string().max(2000),
  type: ServiceKind,
  environment: Environment,
  tags: z.string().refine(raw => parseTags(raw).length <= 32 && parseTags(raw).every(t => Tag.safeParse(t).success), 'tags: letters, digits, - . _ only, 32 max'),
});

export const backendRowSchema = z.object({
  backendId: z.string().uuid().nullable(),
  host: z.string(),
  port: Port,
  protocol: Protocol,
  weight: z.number().int().min(1).max(100),
  ephemeral: z.boolean().optional(),
}).refine(r => !!r.backendId || Host.safeParse(r.host.trim()).success, { message: 'pick a backend or type a host / IP', path: ['host'] });

export const backendsSchema = z.object({
  loadBalancer: z.boolean(),
  lbStrategy: z.enum(LOAD_BALANCER_STRATEGIES),
  backends: z.array(backendRowSchema).max(64).refine(rows => rows.some(isValidBackendRow), { message: 'at least one backend is required', path: [] }),
});

export const loadBalancerSchema = z.object({
  lbStickySessions: z.boolean(),
  lbCookieName: z.string().max(64),
  lbPassHostHeader: z.boolean(),
  insecureSkipVerify: z.boolean(),
});

/** Traefik health check — enabled iff the path is non-empty (no separate flag). */
export const healthCheckSchema = z.object({
  lbHealthPath: emptyOr(PathPrefix.pipe(z.string().max(256))),
  lbHealthInterval: Duration,
  lbHealthTimeout: Duration,
});

export const monitoringSchema = z.object({
  healthCheckMethod: HealthCheckMethod,
  healthCheckInterval: z.number().int().min(10).max(3600),
  healthEndpoint: z.string().max(256),
});

/** Route target. `domainId: ''` means "no route" (allowed in the wizard, refused when a route is being saved). */
export const routeSchema = z.object({
  domainId: emptyOr(z.string().uuid()),
  subdomain: Subdomain,
  pathPrefix: emptyOr(PathPrefix),
  type: RouteKind,
});

export const routeOptionsSchema = z.object({
  enabled: z.boolean(), tlsEnabled: z.boolean(), websocket: z.boolean(), stripPrefix: z.boolean(), passHostHeader: z.boolean(), brandAllErrors: z.boolean(),
});

export const serviceValuesSchema = identitySchema.merge(backendsSchema).merge(loadBalancerSchema).merge(healthCheckSchema).merge(monitoringSchema);
export const routeValuesSchema = routeSchema.merge(routeOptionsSchema);

export type FormGroup = 'identity' | 'backends' | 'loadBalancer' | 'healthCheck' | 'monitoring' | 'route' | 'routeOptions';

const GROUP_SCHEMAS: Record<FormGroup, { schema: z.ZodTypeAny; part: 'service' | 'route' }> = {
  identity: { schema: identitySchema, part: 'service' },
  backends: { schema: backendsSchema, part: 'service' },
  loadBalancer: { schema: loadBalancerSchema, part: 'service' },
  healthCheck: { schema: healthCheckSchema, part: 'service' },
  monitoring: { schema: monitoringSchema, part: 'service' },
  route: { schema: routeSchema, part: 'route' },
  routeOptions: { schema: routeOptionsSchema, part: 'route' },
};

export interface ValidationResult { ok: boolean; errors: Record<string, string> }

/** Validate one or more groups; errors are keyed `service.<field>` / `route.<field>` (`backends.2.host` for rows). */
export function validateGroups(values: ServiceFormValues, groups: FormGroup[]): ValidationResult {
  const errors: Record<string, string> = {};
  for (const g of groups) {
    const { schema, part } = GROUP_SCHEMAS[g];
    const res = schema.safeParse(values[part]);
    if (res.success) continue;
    for (const issue of res.error.issues) {
      const key = `${part}.${issue.path.join('.') || g}`;
      if (!errors[key]) errors[key] = issue.message;
    }
  }
  return { ok: Object.keys(errors).length === 0, errors };
}
