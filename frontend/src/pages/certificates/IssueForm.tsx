// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot UI-2a — « Issue »: a name set of CD's domains, CD's own certificate (key held by CentralDispatch). */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { certManagerApi } from '../../services/api';
import { useCertJob } from './useCertJob';
import JobStatus from './JobStatus';

const input = 'w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500';

export default function IssueForm({ disabledReason }: { disabledReason: string | null }) {
  const { t } = useTranslation('certificates');
  const [formData, setFormData] = useState({ names: '', challenge: 'DNS01' as 'DNS01' | 'HTTP01' });
  const { start, job, refusal, busy } = useCertJob();
  const names = formData.names.split(/[\s,]+/).filter(Boolean);
  return (
    <form className="bg-surface-secondary rounded-xl p-6 border border-border space-y-3" data-testid="issue-form"
      onSubmit={(e) => { e.preventDefault(); start(() => certManagerApi.issue(names, formData.challenge)); }}>
      <label className="block text-sm text-content-secondary" htmlFor="issue-names">{t('issue.names')}</label>
      <textarea id="issue-names" rows={3} className={input} placeholder="*.example.com, example.com" value={formData.names}
        onChange={(e) => setFormData((f) => ({ ...f, names: e.target.value }))} />
      <p className="text-xs text-content-muted">{t('issue.hint')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm text-content-secondary" htmlFor="issue-challenge">{t('col.mode')}</label>
        <select id="issue-challenge" className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-sm text-content-primary" value={formData.challenge}
          onChange={(e) => setFormData((f) => ({ ...f, challenge: e.target.value as 'DNS01' | 'HTTP01' }))}>
          <option value="DNS01">DNS-01</option><option value="HTTP01">HTTP-01</option>
        </select>
        <button type="submit" disabled={!names.length || busy || !!disabledReason} title={disabledReason ?? undefined}
          className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white disabled:opacity-50 disabled:cursor-not-allowed">{t('issue.submit', { count: names.length })}</button>
        <JobStatus job={job} refusal={refusal} />
      </div>
    </form>
  );
}
