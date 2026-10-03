// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot A — the user list shows how each user signs in (derived authProvider). */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import UserListItem from './UserListItem';
import UserGridItem from './UserGridItem';
import type { User } from '../../types/models';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
const base: User = { id: 'u1', email: 'a@example.test', name: 'A', role: 'VIEWER', status: 'ACTIVE', keycloakRoles: [], useKeycloakRole: false, loginCount: 0, createdAt: '', updatedAt: '' };

describe('connection badge', () => {
  it.each(['local', 'sso', 'linked', 'pending_sso', 'none', 'emergency'] as const)('%s → its own label in list and grid views', (p) => {
    const { unmount } = render(<MemoryRouter><UserListItem user={{ ...base, authProvider: p }} /></MemoryRouter>);
    expect(screen.getByText(`users:security.provider.${p}`)).toBeInTheDocument();
    unmount();
    render(<MemoryRouter><UserGridItem user={{ ...base, authProvider: p }} /></MemoryRouter>);
    expect(screen.getByText(`users:security.provider.${p}`)).toBeInTheDocument();
  });
  it('the role source is labelled as such, no longer a bare "Local"/"Keycloak" that reads like the sign-in method', () => {
    render(<MemoryRouter><UserListItem user={{ ...base, authProvider: 'sso', useKeycloakRole: true }} /></MemoryRouter>);
    expect(screen.getByText('users:roleSource: Keycloak')).toBeInTheDocument();
  });
});
