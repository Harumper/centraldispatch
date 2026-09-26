import type { DomainFormData } from './GeneralTab';

export const DOMAIN_FORM_INITIAL: DomainFormData = {
  name: '', description: '', provider: 'MANUAL', traefikId: '',
  certificateType: 'LETSENCRYPT',
  wildcardSans: [], wwwRedirect: 'NONE', forceHttps: true, disableLanOnly: false,
};
