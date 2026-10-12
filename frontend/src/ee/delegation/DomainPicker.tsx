// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** Lot UI-4a — a perimeter: a set of CD domains (checkboxes). */
import { useTranslation } from 'react-i18next';

export default function DomainPicker({ domains, value, onChange }: { domains: Array<{ id: string; name: string }>; value: string[]; onChange: (ids: string[]) => void }) {
  const { t } = useTranslation('delegation');
  if (!domains.length) return <p className="text-xs text-content-muted">{t('consumers.noDomain')}</p>;
  return (
    <fieldset className="max-h-48 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1" aria-label={t('consumers.perimeter')}>
      {domains.map((d) => (
        <label key={d.id} className="flex items-center gap-2 text-sm text-content-secondary">
          <input type="checkbox" checked={value.includes(d.id)} onChange={(e) => onChange(e.target.checked ? [...value, d.id] : value.filter((x) => x !== d.id))} />
          <span className="break-all">{d.name}</span>
        </label>
      ))}
    </fieldset>
  );
}
