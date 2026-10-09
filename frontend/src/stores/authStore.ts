// SPDX-License-Identifier: AGPL-3.0-or-later
import { create } from 'zustand';
import api from '../services/api';
import { registerAuthPurge } from '../services/apiInterceptors';
import { apiUrl } from '../services/apiBase';

interface User {
  id: string;
  username: string;
  name?: string;
  email?: string;
  role: string;
  permissions?: string[];
  /** Delegation: a viewer / operator confined to granted containers (the server enforces it). */
  scoped?: boolean;
  /** Local account facts from /auth/check (never the hash). */
  hasLocalPassword?: boolean;
  hasKeycloak?: boolean;
  emergencyAccess?: boolean;
  mustChangePassword?: boolean;
  /** Guided tour finished or dismissed for good (per user). */
  onboardingDone?: boolean;
  /** First-steps checklist hidden by the user. */
  checklistHidden?: boolean;
}

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  checkAuth: () => Promise<void>;
  login: () => void;
  logout: () => Promise<void>;
  setUser: (user: User | null) => void;
  hasPermission: (permission: string) => boolean;
  hasAnyPermission: (permissions: string[]) => boolean;
  hasRole: (role: string) => boolean;
  isAdmin: () => boolean;
  isOperator: () => boolean;
  /** Delegation: a CLIENT account (its perimeter is enforced server-side; the UI only adapts). */
  isClient: () => boolean;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isAuthenticated: false,
  isLoading: true,

  checkAuth: async () => {
    try {
      const response = await api.get('/auth/check');
      if (response.data.authenticated) {
        set({
          user: response.data.user,
          isAuthenticated: true,
          isLoading: false
        });
      } else {
        // Explicit unauthenticated response from the server
        set({ user: null, isAuthenticated: false, isLoading: false });
      }
    } catch (err: unknown) {
      // Only flip to unauthenticated on an explicit 401 from the server.
      // Network errors, 429 (rate limited), 5xx should keep the cached state
      // so a transient hiccup does not kick the user to /login.
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 401) {
        set({ user: null, isAuthenticated: false, isLoading: false });
      } else {
        // Keep current auth state, just clear loading
        set({ isLoading: false });
      }
    }
  },

  login: () => {
    window.location.href = apiUrl('/auth/login');
  },

  logout: async () => {
    try {
      await api.post('/auth/logout');
    } catch (error) {
      console.error('Logout error:', error);
    }
    set({ user: null, isAuthenticated: false });
    window.location.href = '/login';
  },

  setUser: (user) => set({ user, isAuthenticated: !!user }),

  hasPermission: (permission) => {
    const { user } = get();
    return user?.permissions?.includes(permission) || false;
  },

  hasAnyPermission: (permissions) => {
    const { user } = get();
    if (!user?.permissions) return false;
    return permissions.some(p => user.permissions!.includes(p));
  },

  hasRole: (role) => {
    const { user } = get();
    return user?.role === role;
  },

  isAdmin: () => {
    const { user } = get();
    return user?.role === 'ADMIN';
  },

  isOperator: () => {
    const { user } = get();
    return user?.role === 'ADMIN' || user?.role === 'OPERATOR';
  },

  isClient: () => get().user?.role === 'CLIENT',
}));

// The axios client calls this before redirecting an inactive account to /login.
registerAuthPurge(() => useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false }));

// Check auth on load
useAuthStore.getState().checkAuth();
