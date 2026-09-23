import type { DomainFormData } from './GeneralTab';

export const DOMAIN_FORM_INITIAL: DomainFormData = {
  name: '', description: '', provider: 'MANUAL', traefikId: '',
  autoSync: false, certificateType: 'LETSENCRYPT', ovhCredentialId: '',
  wildcardSans: [], wwwRedirect: 'NONE', forceHttps: true,
};
