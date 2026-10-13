// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings refonte lot 2 — `/account` holds the personal things: account + password, language, theme (out of Settings → General). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AccountPage from './AccountPage';
import PreferencesSection from './PreferencesSection';

vi.mock('./AccountTab', () => ({ default: () => <div data-testid="account-tab" /> }));
const i18n = vi.hoisted(() => ({ language: 'fr', changeLanguage: vi.fn() }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const SOURCES = import.meta.glob('../settings/GeneralTab.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('AccountPage', () => {
  beforeEach(() => { localStorage.clear(); document.documentElement.className = ''; vi.clearAllMocks(); });

  it('account (with the password form) + preferences, under « My account »', () => {
    render(<AccountPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('nav:account');
    expect(screen.getByTestId('account-tab')).toBeInTheDocument();
    expect(screen.getByTestId('pref-language')).toHaveValue('fr');
    expect(screen.getByTestId('pref-theme')).toHaveValue('dark');
  });

  it('language and theme still work as before (i18n switch; theme saved in this browser and applied)', async () => {
    const user = userEvent.setup();
    render(<PreferencesSection />);
    await user.selectOptions(screen.getByTestId('pref-language'), 'en');
    expect(i18n.changeLanguage).toHaveBeenCalledWith('en');
    await user.selectOptions(screen.getByTestId('pref-theme'), 'light');
    expect([localStorage.getItem('theme'), document.documentElement.className]).toEqual(['light', 'theme-light']);
  });

  it('Settings → General no longer carries language or theme', () => {
    const general = SOURCES['../settings/GeneralTab.tsx'];
    for (const key of ['general.language', 'general.theme', 'changeLanguage', "localStorage.setItem('theme'"]) expect(general).not.toContain(key);
  });
});
