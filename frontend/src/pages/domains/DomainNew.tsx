import { FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { GlobeAltIcon } from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import { domainApi, traefikApi, ovhApi } from '../../services/api';
import type { TraefikInstance, OvhCredential } from '../../types/models';
import GeneralTab, { DOMAIN_FORM_INITIAL } from './GeneralTab';
import type { DomainFormData } from './GeneralTab';
import NewPageHeader from '../../components/NewPageHeader';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import { useFormDraft } from '../../hooks/useFormDraft';

const DRAFT_KEY = 'domainNew.draft';

export default function DomainNew() {
  const { t } = useTranslation(['domains', 'common']);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get('returnTo');

  const [formData, setFormData, clearDraft] = useFormDraft<DomainFormData>(
    DRAFT_KEY,
    { ...DOMAIN_FORM_INITIAL },
  );

  const isDirty = formData.name !== '' || formData.description !== '' || formData.traefikId !== '';
  const { confirmLeave } = useUnsavedChanges(isDirty);

  const getReturnHint = (): { label: string; to: string } | null => {
    if (!returnTo) return null;
    if (returnTo.startsWith('/services/new')) return { label: t('common:newPage.cameFromService'), to: returnTo };
    return { label: t('common:newPage.cameFromPrevious'), to: returnTo };
  };

  const { data: instances } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((r: AxiosResponse) => r.data),
  });

  const { data: ovhCredentials } = useQuery<OvhCredential[]>({
    queryKey: ['ovh-credentials'],
    queryFn: () => ovhApi.getCredentials().then((r: AxiosResponse) => r.data),
  });

  const createMutation = useMutation<AxiosResponse, AxiosError<{ error?: string }>, Record<string, unknown>>({
    mutationFn: (data) => domainApi.createDomain(data),
    onSuccess: (r) => {
      toast.success(t('domains:newPage.created'));
      queryClient.invalidateQueries({ queryKey: ['domains'] });
      clearDraft();
      const newId = r.data?.id as string | undefined;
      if (returnTo && newId) {
        sessionStorage.setItem('pendingDomainId', newId);
        navigate(returnTo);
      } else if (newId) {
        navigate(`/domains/${newId}`);
      } else {
        navigate('/domains');
      }
    },
    onError: (e) => toast.error(e.response?.data?.error || t('domains:newPage.createFailed')),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error(t('domains:newPage.nameRequired'));
      return;
    }
    createMutation.mutate({
      ...formData,
      traefikId: formData.traefikId || null,
      ovhCredentialId: formData.ovhCredentialId || null,
    });
  };

  const handleCancel = () => {
    if (!confirmLeave()) return;
    clearDraft();
    if (returnTo) navigate(returnTo);
    else navigate('/domains');
  };

  return (
    <div className="p-8">
      <div className="max-w-3xl mx-auto">
        <NewPageHeader
          title={t('domains:newPage.title')}
          description={t('domains:newPage.description')}
          icon={GlobeAltIcon}
          crumbs={[
            { label: t('domains:newPage.breadcrumb'), to: '/domains' },
            { label: t('domains:newPage.new') },
          ]}
          returnHint={getReturnHint()}
        />

        <div className="bg-surface-secondary rounded-xl border border-border p-8">
          <GeneralTab
            formData={formData}
            setFormData={setFormData}
            editingDomain={null}
            instances={instances}
            ovhCredentials={ovhCredentials}
            onSubmit={handleSubmit}
            onCancel={handleCancel}
          />
        </div>
      </div>
    </div>
  );
}
