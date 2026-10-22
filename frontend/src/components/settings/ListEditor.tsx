// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings socle — an editable list of strings (from DnsSettingsSection), × to remove, + / Enter to add. Validated
 * INLINE: `validate` judges an entry before it is added (it is refused with the reason), `validateList` the whole list
 * (e.g. a minimum / maximum) — said under the list. A pre-check only: the server stays the judge.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PlusIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { INPUT_CLASS_FORM } from '../../lib/ui';

export interface ListEditorProps {
  id: string;
  values: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  /** An entry's problem (null = accepted). */
  validate?: (value: string, values: string[]) => string | null;
  /** The list's problem as a whole (null = fine). */
  validateList?: (values: string[]) => string | null;
}

export default function ListEditor({ id, values, onChange, placeholder, validate, validateList }: ListEditorProps) {
  const { t } = useTranslation(['settings']);
  const [draft, setDraft] = useState('');
  const [entryError, setEntryError] = useState<string | null>(null);
  const add = () => {
    const v = draft.trim();
    if (!v) return;
    if (values.includes(v)) { setDraft(''); setEntryError(null); return; }
    const problem = validate?.(v, values) ?? null;
    if (problem) { setEntryError(problem); return; }
    onChange([...values, v]);
    setDraft(''); setEntryError(null);
  };
  const listError = validateList?.(values) ?? null;
  return (
    <div className="space-y-2" data-testid={`${id}-list`}>
      {values.length > 0 && (
        <ul className="space-y-1.5">
          {values.map((v, i) => (
            <li key={`${v}-${i}`} className="flex items-center gap-2">
              <span className={`${INPUT_CLASS_FORM} font-mono`}>{v}</span>
              <button type="button" onClick={() => onChange(values.filter((_, j) => j !== i))} aria-label={t('settings:dnsConfig.removeAria', { value: v })}
                className="shrink-0 p-2 rounded-lg text-danger hover:bg-danger-bg transition-colors">
                <XMarkIcon className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-2">
        <input id={id} type="text" value={draft} placeholder={placeholder} className={`${INPUT_CLASS_FORM} font-mono`} aria-invalid={!!entryError || undefined}
          onChange={(e) => { setDraft(e.target.value); setEntryError(null); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
        <button type="button" onClick={add} aria-label={t('settings:dnsConfig.addAria')}
          className="shrink-0 p-2 rounded-lg border border-border-secondary text-content-secondary hover:text-content-primary hover:border-primary-500 transition-colors">
          <PlusIcon className="h-4 w-4" />
        </button>
      </div>
      {(entryError || listError) && <p role="alert" className="text-xs text-danger" data-testid={`${id}-error`}>{entryError ?? listError}</p>}
    </div>
  );
}
