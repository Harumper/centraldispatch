// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte lot 2 — `/account`: what belongs to the signed-in person, out of the (admin) settings:
 * account, password (the forced change lands here), language and theme. Reached from the user menu.
 */
import { useTranslation } from 'react-i18next';
import AccountTab from './AccountTab';
import PreferencesSection from './PreferencesSection';

export default function AccountPage() {
  const { t } = useTranslation(['nav', 'settings']);
  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto space-y-6">
      <h1 className="text-2xl font-bold text-content-primary">{t('nav:account')}</h1>
      <div className="bg-surface-secondary rounded-xl border border-border p-5 sm:p-8"><AccountTab /></div>
      <div className="bg-surface-secondary rounded-xl border border-border p-5 sm:p-8"><PreferencesSection /></div>
    </div>
  );
}
