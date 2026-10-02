// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import Gate from './Gate';
import { useAuthStore } from '../stores/authStore';

function setUser(role: string, permissions: string[]) {
  useAuthStore.setState({
    user: { id: 'u1', username: 'tester', role, permissions },
    isAuthenticated: true,
    isLoading: false,
  });
}

describe('<Gate>', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false });
  });

  it('renders children when the user has the required permission', () => {
    setUser('ADMIN', ['backends:write']);
    render(
      <Gate permission="backends:write">
        <button>Create</button>
      </Gate>
    );
    expect(screen.getByText('Create')).toBeInTheDocument();
  });

  it('hides children when the user lacks the permission', () => {
    setUser('VIEWER', ['backends:read']);
    render(
      <Gate permission="backends:write">
        <button>Create</button>
      </Gate>
    );
    expect(screen.queryByText('Create')).not.toBeInTheDocument();
  });

  it('shows the fallback when provided and the user lacks permission', () => {
    setUser('VIEWER', []);
    render(
      <Gate permission="backends:delete" fallback={<span>read only</span>}>
        <button>Delete</button>
      </Gate>
    );
    expect(screen.queryByText('Delete')).not.toBeInTheDocument();
    expect(screen.getByText('read only')).toBeInTheDocument();
  });

  it('accepts an array of permissions with OR semantics', () => {
    setUser('OPERATOR', ['services:write']);
    render(
      <Gate permission={['services:write', 'services:delete']}>
        <button>Edit</button>
      </Gate>
    );
    expect(screen.getByText('Edit')).toBeInTheDocument();
  });

  it('hides children when none of the array permissions match', () => {
    setUser('VIEWER', ['services:read']);
    render(
      <Gate permission={['services:write', 'services:delete']}>
        <button>Edit</button>
      </Gate>
    );
    expect(screen.queryByText('Edit')).not.toBeInTheDocument();
  });
});
