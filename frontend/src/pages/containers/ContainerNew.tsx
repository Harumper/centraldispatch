// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef, useState, FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ServerStackIcon } from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import { traefikApi } from '../../services/api';
import type { TraefikInstance } from '../../types/models';
import InstanceFormFields from './InstanceFormFields';
import { INITIAL_FORM_DATA, type InstanceFormData } from './instanceFormTypes';
import { portClashes } from '../../lib/publishedPorts';
import NewPageHeader from '../../components/NewPageHeader';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import { useFormDraft } from '../../hooks/useFormDraft';

const DRAFT_KEY = 'containerNew.draft';

export default function ContainerNew() {
  const { t } = useTranslation(['containers', 'common']);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get('returnTo');

  const [formData, setFormData, clearDraft] = useFormDraft<InstanceFormData>(
    DRAFT_KEY,
    { ...INITIAL_FORM_DATA },
  );
  const [error, setError] = useState<string | null>(null);

  const isDirty = formData.name !== '' || formData.description !== '';
  const { confirmLeave } = useUnsavedChanges(isDirty);

  const getReturnHint = (): { label: string; to: string } | null => {
    if (!returnTo) return null;
    return { label: t('common:newPage.cameFromPrevious'), to: returnTo };
  };

  const { data: instances } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((r: AxiosResponse) => r.data),
  });

  const masterInstances = instances?.filter((i) => i.role === 'MASTER') || [];
  // Sensible default once instances are known (untouched form only): the first instance is a Master;
  // after that, a dispatcher behind the (only) Master. Never a standalone dispatcher by default.
  const roleInitialized = useRef(false);
  useEffect(() => {
    if (!instances || roleInitialized.current) return;
    roleInitialized.current = true;
    if (isDirty) return;
    const masters = instances.filter((i) => i.role === 'MASTER');
    setFormData({ ...formData, role: masters.length === 0 ? 'MASTER' : 'DISPATCHER', parentId: masters.length === 1 ? masters[0].id : '', standalone: false });
  }, [instances]); // eslint-disable-line react-hooks/exhaustive-deps -- one-shot default, must not fight later edits
  const toPort = (v: number | string) => parseInt(String(v));
  const candidate = {
    role: formData.role, parentId: formData.role === 'DISPATCHER' && !formData.standalone ? formData.parentId || 'pending' : null,
    httpPort: toPort(formData.httpPort), httpsPort: toPort(formData.httpsPort), dashboardPort: formData.dashboardPort ? toPort(formData.dashboardPort) : null,
  };
  const clashes = portClashes(candidate, instances);

  const createMutation = useMutation<AxiosResponse, AxiosError<{ error?: string }>, Record<string, unknown>>({
    mutationFn: (data) => traefikApi.createInstance(data),
    onSuccess: (r) => {
      toast.success(t('containers:newPage.created'));
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
      clearDraft();
      const newId = r.data?.id as string | undefined;
      if (returnTo) navigate(returnTo);
      else if (newId) navigate(`/containers/${newId}`);
      else navigate('/containers');
    },
    onError: (e) => toast.error(e.response?.data?.error || t('containers:newPage.createFailed')),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setError(t('containers:newPage.nameRequired'));
      return;
    }
    if (formData.role === 'DISPATCHER' && !formData.standalone && !formData.parentId) {
      setError(t(masterInstances.length === 0 ? 'containers:form.noMasterYet' : 'containers:form.parentRequired'));
      return;
    }
    if (clashes.length > 0) {
      setError(t('containers:form.portClash', { list: clashes.map((c) => `${c.port}/${c.proto} (${c.instance})`).join(', ') }));
      return;
    }
    setError(null);
    const { standalone, ...fields } = formData;
    createMutation.mutate({
      ...fields,
      httpPort: parseInt(String(formData.httpPort)),
      httpsPort: parseInt(String(formData.httpsPort)),
      dashboardPort: formData.dashboardPort ? parseInt(String(formData.dashboardPort)) : null,
      parentId: formData.role === 'DISPATCHER' && !standalone ? formData.parentId || null : null,
    });
  };

  const handleCancel = () => {
    if (!confirmLeave()) return;
    clearDraft();
    if (returnTo) navigate(returnTo);
    else navigate('/containers');
  };

  const busy = createMutation.isPending;

  return (
    <div className="p-4 sm:p-8">
      <div className="max-w-3xl mx-auto">
        <NewPageHeader
          title={t('containers:newPage.title')}
          description={t('containers:newPage.description')}
          icon={ServerStackIcon}
          crumbs={[
            { label: t('containers:newPage.breadcrumb'), to: '/containers' },
            { label: t('containers:newPage.new') },
          ]}
          returnHint={getReturnHint()}
        />

        <form onSubmit={handleSubmit} className="bg-surface-secondary rounded-xl border border-border p-8">
          <InstanceFormFields
            formData={formData}
            setFormData={setFormData}
            masterInstances={masterInstances}
          />

          {clashes.length > 0 && (
            <div role="alert" data-testid="port-clash" className="mt-4 p-3 bg-amber-500/10 border border-amber-500/40 rounded-lg text-sm text-warning">
              {t('containers:form.portClash', { list: clashes.map((c) => `${c.port}/${c.proto} (${c.instance})`).join(', ') })}
            </div>
          )}

          {error && (
            <div className="mt-4 p-3 bg-red-500/10 border border-danger-border rounded-lg text-sm text-red-400">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-6 mt-6 border-t border-border">
            <button type="button" onClick={handleCancel} disabled={busy}
              className="px-4 py-2 text-content-secondary hover:text-content-primary disabled:opacity-50">
              {t('common:cancel')}
            </button>
            <button type="submit" disabled={busy}
              className="px-6 py-2 bg-primary-700 hover:bg-primary-800 rounded-lg text-white disabled:opacity-50">
              {busy ? t('containers:newPage.submitting') : t('containers:newPage.submit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
