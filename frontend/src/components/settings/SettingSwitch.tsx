// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings socle — the on/off switch of the settings pages (tokens, a real `role="switch"`, named by its row's label). */
export default function SettingSwitch({ id, checked, onChange, disabled, testId }: { id: string; checked: boolean; onChange: (next: boolean) => void; disabled?: boolean; testId?: string }) {
  return (
    <button id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} data-testid={testId}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors disabled:opacity-50 ${checked ? 'bg-primary-600 border-primary-600' : 'bg-surface-tertiary border-border-secondary'}`}>
      <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  );
}
