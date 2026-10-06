// SPDX-License-Identifier: AGPL-3.0-or-later
import { useFeatures } from '../../hooks/useFeatures';
import { useState, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { UserPlusIcon, KeyIcon } from '@heroicons/react/24/outline';
import type { AxiosError } from 'axios';
import { usersApi, authApi } from '../../services/api';
import NewPageHeader from '../../components/NewPageHeader';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import { useFormDraft } from '../../hooks/useFormDraft';
import ProviderChoice from './ProviderChoice';
import TemporaryPasswordNotice from './TemporaryPasswordNotice';
import { availableProviders, type NewUserProvider } from './userProviders';
import type { UserRole, UserStatus } from '../../types/models';
import { INPUT_CLASS as SELECT_CLASS } from '../../lib/ui';

const INPUT_CLASS =
  'w-full px-4 py-2.5 bg-surface-tertiary border rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';
const INPUT_OK = 'border-border-secondary';
const INPUT_ERR = 'border-red-500';

const DRAFT_KEY = 'userNew.draft';

interface DraftState {
  provider: NewUserProvider | '';
  email: string;
  name: string;
  role: UserRole;
  status: UserStatus;
  useKeycloakRole: boolean;
  notes: string;
}

const INITIAL_DRAFT: DraftState = {
  provider: '', email: '', name: '', role: 'VIEWER', status: 'ACTIVE',
  useKeycloakRole: true, notes: '',
};

interface FieldErrors { email?: string }

export default function UserNew() {
  const { t } = useTranslation(['users', 'common']);
  const { delegation } = useFeatures();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [draft, setDraft, clearDraft] = useFormDraft<DraftState>(DRAFT_KEY, INITIAL_DRAFT);
  // Offer only the sign-in methods enabled on the server (GET /auth/providers, which knows local auth).
  const { data: providers, isPending: providersLoading } = useQuery({ queryKey: ['auth-providers'], queryFn: authApi.providers, staleTime: 60_000 });
  const available = availableProviders(providers);
  const provider: NewUserProvider | undefined = draft.provider && available.includes(draft.provider) ? draft.provider : available[0];
  // V-clarté: an SSO account is a PRE-APPROVAL, matched by verified email at the first Keycloak sign-in
  const keycloakMode = provider === 'sso';
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});

  const isDirty = !!(draft.email || draft.name || draft.notes);
  const { confirmLeave } = useUnsavedChanges(isDirty);

  const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => usersApi.create(data),
    onSuccess: (user) => {
      toast.success(t('users:toasts.created'));
      queryClient.invalidateQueries({ queryKey: ['users'] });
      clearDraft();
      // Local account: show the temporary password once before leaving; SSO: nothing to hand over.
      if (user.temporaryPassword) setCreated({ email: user.email, password: user.temporaryPassword });
      else navigate('/users');
    },
    onError: (e: AxiosError<{ error?: string }>) =>
      toast.error(e.response?.data?.error || t('users:toasts.createFailed')),
  });

  const validate = (): FieldErrors => {
    const e: FieldErrors = {};
    if (!draft.email.trim()) e.email = t('users:form.emailRequired');
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim())) e.email = t('users:form.emailInvalid');
    return e;
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length > 0 || !provider) return;
    createMutation.mutate({
      provider,
      email: draft.email.trim(),
      name: draft.name.trim() || undefined,
      role: draft.role,
      status: draft.status,
      // a local account's role is always managed here (the server forces it too)
      ...(provider === 'sso' ? { useKeycloakRole: draft.useKeycloakRole } : {}),
      notes: draft.notes.trim() || undefined,
    });
  };

  const handleCancel = () => {
    if (!confirmLeave()) return;
    clearDraft();
    navigate('/users');
  };

  const busy = createMutation.isPending;

  return (
    <div className="p-4 sm:p-8">
      <div className="max-w-3xl mx-auto">
        <NewPageHeader
          title={t('users:newUser')}
          description={t('users:newUserDescription')}
          icon={UserPlusIcon}
          crumbs={[{ label: t('users:title'), to: '/users' }, { label: t('users:newUser') }]}
        />

        {created ? <TemporaryPasswordNotice email={created.email} password={created.password} onDone={() => navigate('/users')} /> : (
        <form onSubmit={handleSubmit} className="bg-surface-secondary rounded-xl border border-border p-8 space-y-6">
          {!providersLoading && available.length === 0 && <p role="alert" className="text-sm text-amber-300">{t('users:form.provider.none')}</p>}
          <ProviderChoice available={available} value={provider ?? 'local'} onChange={(p) => setDraft({ ...draft, provider: p, role: p !== 'local' && draft.role === 'CLIENT' ? 'VIEWER' : draft.role })} disabled={busy} />
          {keycloakMode && (
            <div role="note" className="flex items-start gap-3 p-4 rounded-lg bg-amber-500/10 border border-amber-500/30">
              <KeyIcon className="h-5 w-5 text-amber-400 flex-shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="text-amber-200 font-medium">{t('users:form.keycloakModeTitle')}</p>
                <p className="text-content-secondary mt-1">{t('users:form.keycloakModeDesc')}</p>
              </div>
            </div>
          )}
          {/* Email */}
          <div>
            <label htmlFor="user-email" className="block text-sm text-content-secondary mb-1">
              {t('users:email')} *
            </label>
            <input id="user-email" type="email" value={draft.email}
              onChange={(e) => { setDraft({ ...draft, email: e.target.value }); if (errors.email) setErrors({}); }}
              placeholder={t('users:form.emailPlaceholder')}
              className={`${INPUT_CLASS} ${errors.email ? INPUT_ERR : INPUT_OK}`} disabled={busy}
              aria-invalid={!!errors.email} aria-describedby={errors.email ? 'user-email-error' : undefined} />
            {errors.email && <p id="user-email-error" className="text-xs text-red-400 mt-1">{errors.email}</p>}
          </div>

          {/* Name */}
          <div>
            <label htmlFor="user-name" className="block text-sm text-content-secondary mb-1">
              {t('users:name')}
            </label>
            <input id="user-name" type="text" value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder={t('users:form.namePlaceholder')}
              className={`${INPUT_CLASS} ${INPUT_OK}`} disabled={busy} />
          </div>

          {/* Role & Status */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="user-role" className="block text-sm text-content-secondary mb-1">
                {t('users:role')}
              </label>
              <select id="user-role" value={draft.role}
                onChange={(e) => setDraft({ ...draft, role: e.target.value as UserRole })}
                className={SELECT_CLASS} disabled={busy}>
                <option value="VIEWER">{t('users:form.roleViewer')}</option>
                <option value="OPERATOR">{t('users:form.roleOperator')}</option>
                <option value="ADMIN">{t('users:form.roleAdmin')}</option>
                {/* Delegation: a CLIENT is a local account, only offered when the module is on */}
                {delegation && provider === 'local' && <option value="CLIENT">{t('users:form.roleClient')}</option>}
              </select>
            </div>
            <div>
              <label htmlFor="user-status" className="block text-sm text-content-secondary mb-1">
                {t('users:status')}
              </label>
              <select id="user-status" value={draft.status}
                onChange={(e) => setDraft({ ...draft, status: e.target.value as UserStatus })}
                className={SELECT_CLASS} disabled={busy}>
                {/* PENDING is the SSO auto-provisioning state, not a manual pre-approval: not offered here */}
                <option value="ACTIVE">{t('common:status.active')}</option>
                <option value="INACTIVE">{t('common:status.inactive')}</option>
              </select>
            </div>
          </div>

          {/* Keycloak toggle (SSO accounts only: a local account's role is managed here) */}
          {keycloakMode && <div className="space-y-1">
            <div className="flex items-center gap-3">
              <input type="checkbox" id="user-keycloak" checked={draft.useKeycloakRole}
                onChange={(e) => setDraft({ ...draft, useKeycloakRole: e.target.checked })}
                className="rounded bg-surface-primary border-border-secondary text-primary-500" disabled={busy} />
              <label htmlFor="user-keycloak" className="text-sm text-content-secondary">
                {t('users:form.useKeycloakRole')}
              </label>
            </div>
            <p className="text-xs text-content-muted ml-7">{t('users:form.keycloakHint')}</p>
          </div>}

          {/* Notes */}
          <div>
            <label htmlFor="user-notes" className="block text-sm text-content-secondary mb-1">
              {t('users:form.adminNotes')}
            </label>
            <textarea id="user-notes" value={draft.notes}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              placeholder={t('users:form.notesPlaceholder')} rows={3}
              className={`${INPUT_CLASS} ${INPUT_OK} resize-none`} disabled={busy} />
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-4 border-t border-border">
            <button type="button" onClick={handleCancel} disabled={busy}
              className="px-4 py-2 text-content-secondary hover:text-content-primary disabled:opacity-50">
              {t('common:cancel')}
            </button>
            <button type="submit" disabled={busy || !provider}
              className="px-6 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white disabled:opacity-50">
              {busy ? t('common:creating') : keycloakMode ? t('users:form.preapproveUser') : t('users:form.createUser')}
            </button>
          </div>
        </form>
        )}
      </div>
    </div>
  );
}
