// SPDX-License-Identifier: AGPL-3.0-or-later
import { useFeatures } from '../../hooks/useFeatures';
import { useState, Suspense } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  ShieldCheckIcon, CheckCircleIcon,
  XCircleIcon, TrashIcon,
} from '@heroicons/react/24/outline';
import { usersApi } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import DetailLayout from '../../components/DetailLayout';
import { useAuthStore } from '../../stores/authStore';
import { formatDate } from '../../utils/formatDate';
import { ROLE_BADGES, STATUS_BADGES } from './userBadges';
import UserSecurityPanel from './UserSecurityPanel';
import type { User, UserRole, UserStatus } from '../../types/models';
import { INPUT_CLASS } from '../../lib/ui';
import { eeLazy } from '../../eeModules';

const SELECT_CLASS = INPUT_CLASS;
// Delegation module: fetched only when an admin opens a CLIENT / VIEWER / OPERATOR account with the
// module on — the client's containers, or a staff perimeter (none = full access). Never for an ADMIN.
const ScopeSection = eeLazy<{ userId: string; role: 'CLIENT' | 'VIEWER' | 'OPERATOR' }>('delegation', 'ScopeSection');

export default function UserDetail() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation(['users', 'common']);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { user: currentUser } = useAuthStore();
  const { delegation } = useFeatures();

  const { data: user, isLoading } = useQuery<User>({
    queryKey: ['users', id],
    queryFn: () => usersApi.get(id!) as Promise<User>,
    enabled: !!id,
  });

  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<{ name: string; role: UserRole; status: UserStatus; useKeycloakRole: boolean; notes: string } | null>(null);
  const [approveRole, setApproveRole] = useState<UserRole>('VIEWER');

  const startEditing = () => {
    if (!user) return;
    setForm({ name: user.name || '', role: user.role, status: user.status, useKeycloakRole: user.useKeycloakRole, notes: user.notes || '' });
    setEditing(true);
  };

  const cancelEditing = () => { setEditing(false); setForm(null); };

  const updateMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => usersApi.update(id!, data),
    onSuccess: () => {
      toast.success(t('users:toasts.updated'));
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setEditing(false); setForm(null);
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || t('common:errors.saveFailed')),
  });

  const deleteMutation = useMutation({
    mutationFn: () => usersApi.delete(id!),
    onSuccess: () => {
      toast.success(t('users:toasts.deleted'));
      queryClient.invalidateQueries({ queryKey: ['users'] });
      navigate('/users');
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || t('common:errors.deleteFailed')),
  });

  const approveMutation = useMutation({
    mutationFn: (role: string) => usersApi.approve(id!, role),
    onSuccess: () => {
      toast.success(t('users:toasts.approved'));
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || t('users:toasts.approveFailed')),
  });

  const rejectMutation = useMutation({
    mutationFn: () => usersApi.reject(id!),
    onSuccess: () => {
      toast.success(t('users:toasts.rejected'));
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || t('users:toasts.rejectFailed')),
  });

  const handleSave = () => {
    if (!form) return;
    updateMutation.mutate({ name: form.name.trim() || undefined, role: form.role, status: form.status, useKeycloakRole: form.useKeycloakRole, notes: form.notes.trim() || undefined });
  };

  const handleDelete = async () => {
    if (await confirm({ title: t('users:deleteUser'), message: t('users:detail.deleteConfirm', { name: user?.name || user?.email }), confirmLabel: t('common:delete'), variant: 'danger' })) {
      deleteMutation.mutate();
    }
  };

  const back = { label: t('common:back'), onClick: () => navigate('/users') };
  if (isLoading) return <DetailLayout back={back} icon={null} title="" loading />;
  if (!user) return <DetailLayout back={back} icon={null} title="" notFound={{ label: t('common:errors.notFound') }} />;

  const roleBadge = ROLE_BADGES[user.role];
  const statusBadge = STATUS_BADGES[user.status];
  const isSelf = user.email === currentUser?.email;

  return (
    <DetailLayout
      back={back}
      maxWidth="3xl"
      card={false}
      icon={
        <div className="w-14 h-14 rounded-full bg-surface-tertiary flex items-center justify-center border border-border" data-testid="user-avatar">
          <span className="text-2xl font-medium text-content-secondary">{(user.name || user.email).charAt(0).toUpperCase()}</span>
        </div>
      }
      title={user.name || user.email}
      subtitle={<>{user.email}{isSelf && <span className="ml-2 text-xs text-primary-400">({t('users:detail.you')})</span>}</>}
      badges={<>
        <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${roleBadge.color}`}>
          <roleBadge.icon className="h-3 w-3" /> {t(roleBadge.label)}
        </span>
        <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${statusBadge.color}`}>
          <statusBadge.icon className="h-3 w-3" /> {t(statusBadge.label)}
        </span>
      </>}
      belowHeader={user.status === 'PENDING' && (
        <div className="mb-6 bg-orange-900/30 border border-orange-600 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheckIcon className="h-5 w-5 text-orange-400" />
            <h3 className="font-medium text-orange-300">{t('users:detail.pendingTitle')}</h3>
          </div>
          <div className="flex items-end gap-3">
            <div className="flex-1">
              <label className="block text-sm text-orange-300 mb-1">{t('users:detail.assignRole')}</label>
              <select value={approveRole} onChange={(e) => setApproveRole(e.target.value as UserRole)}
                className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary">
                <option value="VIEWER">{t('users:form.roleViewer')}</option>
                <option value="OPERATOR">{t('users:form.roleOperator')}</option>
                <option value="ADMIN">{t('users:form.roleAdmin')}</option>
              </select>
            </div>
            <button onClick={() => approveMutation.mutate(approveRole)} disabled={approveMutation.isPending}
              className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg disabled:opacity-50 flex items-center gap-2">
              <CheckCircleIcon className="h-4 w-4" /> {t('users:approve')}
            </button>
            <button onClick={() => rejectMutation.mutate()} disabled={rejectMutation.isPending}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg disabled:opacity-50 flex items-center gap-2">
              <XCircleIcon className="h-4 w-4" /> {t('users:reject')}
            </button>
          </div>
        </div>
      )}
    >
      {/* Info / Edit form — the page keeps its own cards (the danger zone is a second one). */}
      <div className="bg-surface-secondary rounded-xl border border-border p-8 space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-content-primary">{t('users:detail.information')}</h2>
          {!editing && <button onClick={startEditing} className="text-sm text-primary-400 hover:text-primary-300">{t('common:edit')}</button>}
        </div>

        {editing && form ? (
          <EditForm form={form} setForm={setForm} busy={updateMutation.isPending} onSave={handleSave} onCancel={cancelEditing} />
        ) : (
          <ReadView user={user} />
        )}
      </div>

      {delegation && user.role !== 'ADMIN' && currentUser?.role === 'ADMIN' && (
        <Suspense fallback={null}><ScopeSection userId={user.id} role={user.role} /></Suspense>
      )}

      {/* Danger zone */}
      <UserSecurityPanel user={user} isSelf={isSelf} />

      {!isSelf && (
        <div className="mt-6 bg-surface-secondary rounded-xl border border-danger-border p-6">
          <h3 className="text-sm font-semibold text-red-400 uppercase mb-3">{t('common:dangerZone')}</h3>
          <div className="flex items-center justify-between">
            <p className="text-sm text-content-secondary">{t('users:detail.deleteWarning')}</p>
            <button onClick={handleDelete} disabled={deleteMutation.isPending}
              className="flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg disabled:opacity-50">
              <TrashIcon className="h-4 w-4" /> {t('users:deleteUser')}
            </button>
          </div>
        </div>
      )}
    </DetailLayout>
  );
}

/* ---- Sub-components ---- */

function ReadView({ user }: { user: User }) {
  const { t } = useTranslation(['users', 'common']);
  const Field = ({ label, value }: { label: string; value: string | undefined | null }) => (
    <div>
      <dt className="text-sm text-content-secondary">{label}</dt>
      <dd className="text-content-primary mt-0.5">{value || <span className="text-content-muted">—</span>}</dd>
    </div>
  );
  return (
    <dl className="grid grid-cols-2 gap-5">
      <Field label={t('users:email')} value={user.email} />
      <Field label={t('users:name')} value={user.name} />
      <Field label={t('users:role')} value={user.role} />
      <Field label={t('users:status')} value={user.status} />
      <Field label={t('users:roleSource')} value={user.useKeycloakRole ? 'Keycloak' : 'Local'} />
      <Field label={t('users:lastLogin')} value={user.lastLoginAt ? `${formatDate(user.lastLoginAt)} (${user.loginCount} login${user.loginCount !== 1 ? 's' : ''})` : t('common:never')} />
      {user.notes && <div className="col-span-2"><dt className="text-sm text-content-secondary">{t('users:form.adminNotes')}</dt><dd className="text-content-primary mt-0.5 whitespace-pre-line">{user.notes}</dd></div>}
    </dl>
  );
}

interface EditFormProps {
  form: { name: string; role: UserRole; status: UserStatus; useKeycloakRole: boolean; notes: string };
  setForm: (f: EditFormProps['form']) => void;
  busy: boolean;
  onSave: () => void;
  onCancel: () => void;
}

function EditForm({ form, setForm, busy, onSave, onCancel }: EditFormProps) {
  const { t } = useTranslation(['users', 'common']);
  const { delegation } = useFeatures();
  return (
    <div className="space-y-5">
      <div>
        <label className="block text-sm text-content-secondary mb-1">{t('users:name')}</label>
        <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
          className={INPUT_CLASS} disabled={busy} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm text-content-secondary mb-1">{t('users:role')}</label>
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
            className={SELECT_CLASS} disabled={busy}>
            <option value="VIEWER">{t('users:form.roleViewer')}</option>
            <option value="OPERATOR">{t('users:form.roleOperator')}</option>
            <option value="ADMIN">{t('users:form.roleAdmin')}</option>
            {(delegation || form.role === 'CLIENT') && <option value="CLIENT">{t('users:form.roleClient')}</option>}
          </select>
        </div>
        <div>
          <label className="block text-sm text-content-secondary mb-1">{t('users:status')}</label>
          <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as UserStatus })}
            className={SELECT_CLASS} disabled={busy}>
            <option value="ACTIVE">{t('common:status.active')}</option>
            <option value="INACTIVE">{t('common:status.inactive')}</option>
            <option value="PENDING">{t('common:status.pending')}</option>
          </select>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <input type="checkbox" id="edit-keycloak" checked={form.useKeycloakRole}
          onChange={(e) => setForm({ ...form, useKeycloakRole: e.target.checked })}
          className="rounded bg-surface-primary border-border-secondary text-primary-500" disabled={busy} />
        <label htmlFor="edit-keycloak" className="text-sm text-content-secondary">{t('users:form.useKeycloakRole')}</label>
      </div>
      <div>
        <label className="block text-sm text-content-secondary mb-1">{t('users:form.adminNotes')}</label>
        <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })}
          rows={3} className={`${INPUT_CLASS} resize-none`} disabled={busy} />
      </div>
      <div className="flex justify-end gap-3 pt-4 border-t border-border">
        <button onClick={onCancel} disabled={busy} className="px-4 py-2 text-content-secondary hover:text-content-primary">{t('common:cancel')}</button>
        <button onClick={onSave} disabled={busy}
          className="px-4 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white disabled:opacity-50">
          {busy ? t('common:saving') : t('common:save')}
        </button>
      </div>
    </div>
  );
}
