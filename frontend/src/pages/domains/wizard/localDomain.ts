/** Mirror of backend dnsService.LOCAL_SUFFIXES: such a domain is forced to LOCAL/mkcert on creation, no ACME challenge. */
export const LOCAL_SUFFIXES = ['.local', '.lan', '.home', '.internal', '.test', '.localhost'];
export const isLocalDomainName = (name: string): boolean => LOCAL_SUFFIXES.some((s) => name.trim().toLowerCase().endsWith(s));
/** Same regex as backend routes/domains/domains.ts (name validation). */
export const DOMAIN_NAME_RE = /^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+$/;
