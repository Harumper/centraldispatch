import type { DomainFormData } from './GeneralTab';

export const DOMAIN_FORM_INITIAL: DomainFormData = {
  name: '', description: '', traefikId: '',
  certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD',
  wildcardSans: [], wwwRedirect: 'NONE', forceHttps: true, disableLanOnly: false,
};
