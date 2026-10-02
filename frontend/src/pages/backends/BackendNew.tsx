// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ServerStackIcon } from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import { backendApi } from '../../services/api';
import NewPageHeader from '../../components/NewPageHeader';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import { useFormDraft } from '../../hooks/useFormDraft';

const INPUT_CLASS =
  'w-full px-4 py-2.5 bg-surface-tertiary border rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';
const INPUT_OK = 'border-border-secondary';
const INPUT_ERR = 'border-red-500';

const SS_PENDING_BACKEND = 'pendingBackendId';
const DRAFT_KEY = 'backendNew.draft';

interface FieldErrors {
  name?: string;
  host?: string;
}

interface DraftState {
  name: string;
  host: string;
  description: string;
  tagsInput: string;
}

const INITIAL_DRAFT: DraftState = { name: '', host: '', description: '', tagsInput: '' };

export default function BackendNew() {
  const { t } = useTranslation(['backends', 'common']);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get('returnTo');

  const [draft, setDraft, clearDraft] = useFormDraft<DraftState>(DRAFT_KEY, INITIAL_DRAFT);
  const { name, host, description, tagsInput } = draft;
  const [errors, setErrors] = useState<FieldErrors>({});

  const isDirty = !!(name || host || description || tagsInput);
  const { confirmLeave } = useUnsavedChanges(isDirty);

  const getReturnHint = (): { label: string; to: string } | null => {
    if (!returnTo) return null;
    if (returnTo.startsWith('/services/new')) return { label: t('common:newPage.cameFromService'), to: returnTo };
    if (returnTo.startsWith('/services/')) return { label: t('common:newPage.cameFromServiceSettings'), to: returnTo };
    return { label: t('common:newPage.cameFromPrevious'), to: returnTo };
  };

  const createMutation = useMutation<AxiosResponse, AxiosError<{ error?: string }>, Record<string, unknown>>({
    mutationFn: (data) => backendApi.create(data),
    onSuccess: (r) => {
      toast.success(t('backends:toasts.created'));
      queryClient.invalidateQueries({ queryKey: ['backends'] });
      clearDraft();
      const newId = r.data?.id as string | undefined;
      if (returnTo && newId) {
        sessionStorage.setItem(SS_PENDING_BACKEND, newId);
        navigate(returnTo);
      } else if (newId) {
        navigate(`/backends/${newId}`);
      } else {
        navigate('/backends');
      }
    },
    onError: (e) => toast.error(e.response?.data?.error || t('backends:toasts.createFailed')),
  });

  const validate = (): FieldErrors => {
    const e: FieldErrors = {};
    if (!name.trim()) e.name = t('backends:form.nameRequired');
    if (!host.trim()) e.host = t('backends:form.hostRequired');
    return e;
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length > 0) return;
    createMutation.mutate({
      name: name.trim(),
      host: host.trim(),
      description: description.trim() || null,
      tags: tagsInput.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean),
    });
  };

  const handleCancel = () => {
    if (!confirmLeave()) return;
    clearDraft();
    if (returnTo) navigate(returnTo);
    else navigate('/backends');
  };

  const busy = createMutation.isPending;

  return (
    <div className="p-4 sm:p-8">
      <div className="max-w-3xl mx-auto">
        <NewPageHeader
          title={t('backends:newBackend')}
          description={t('backends:newBackendDescription')}
          icon={ServerStackIcon}
          crumbs={[{ label: t('backends:title'), to: '/backends' }, { label: t('backends:newBackend') }]}
          returnHint={getReturnHint()}
        />

        <form onSubmit={handleSubmit}
          className="bg-surface-secondary rounded-xl border border-border p-8 space-y-6">
          <div>
            <label htmlFor="backend-name" className="block text-sm text-content-secondary mb-1">{t('backends:form.name')} *</label>
            <input
              id="backend-name"
              type="text"
              value={name}
              onChange={(e) => { setDraft({ ...draft, name: e.target.value }); if (errors.name) setErrors({ ...errors, name: undefined }); }}
              placeholder={t('backends:form.namePlaceholder')}
              className={`${INPUT_CLASS} ${errors.name ? INPUT_ERR : INPUT_OK}`}
              disabled={busy}
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'backend-name-error' : 'backend-name-help'}
            />
            {errors.name ? (
              <p id="backend-name-error" className="text-xs text-red-400 mt-1">{errors.name}</p>
            ) : (
              <p id="backend-name-help" className="text-xs text-content-muted mt-1">{t('backends:form.nameHelp')}</p>
            )}
          </div>

          <div>
            <label htmlFor="backend-host" className="block text-sm text-content-secondary mb-1">{t('backends:form.host')} *</label>
            <input
              id="backend-host"
              type="text"
              value={host}
              onChange={(e) => { setDraft({ ...draft, host: e.target.value }); if (errors.host) setErrors({ ...errors, host: undefined }); }}
              placeholder={t('backends:form.hostPlaceholder')}
              className={`${INPUT_CLASS} ${errors.host ? INPUT_ERR : INPUT_OK}`}
              disabled={busy}
              aria-invalid={!!errors.host}
              aria-describedby={errors.host ? 'backend-host-error' : 'backend-host-help'}
            />
            {errors.host ? (
              <p id="backend-host-error" className="text-xs text-red-400 mt-1">{errors.host}</p>
            ) : (
              <p id="backend-host-help" className="text-xs text-content-muted mt-1">{t('backends:form.hostHelp')}</p>
            )}
          </div>

          <div>
            <label htmlFor="backend-description" className="block text-sm text-content-secondary mb-1">{t('backends:form.description')}</label>
            <input
              id="backend-description"
              type="text"
              value={description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              placeholder={t('backends:form.descriptionPlaceholder')}
              className={`${INPUT_CLASS} ${INPUT_OK}`}
              disabled={busy}
            />
          </div>

          <div>
            <label htmlFor="backend-tags" className="block text-sm text-content-secondary mb-1">{t('backends:form.tags')}</label>
            <input
              id="backend-tags"
              type="text"
              value={tagsInput}
              onChange={(e) => setDraft({ ...draft, tagsInput: e.target.value })}
              placeholder={t('backends:form.tagsPlaceholder')}
              className={`${INPUT_CLASS} ${INPUT_OK}`}
              disabled={busy}
            />
            <p className="text-xs text-content-muted mt-1">{t('backends:form.tagsHelp')}</p>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-border">
            <button type="button" onClick={handleCancel} disabled={busy}
              className="px-4 py-2 text-content-secondary hover:text-content-primary disabled:opacity-50">
              {t('common:cancel')}
            </button>
            <button type="submit" disabled={busy}
              className="px-6 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white disabled:opacity-50">
              {busy ? t('backends:button.creating') : t('backends:button.createBackend')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
