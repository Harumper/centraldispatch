// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The ONE axios instance (base URL, credentials, 401/403 interceptor), extracted from
 * api.ts (Q4). Domain modules import it; components keep importing from services/api.
 */
import axios, { AxiosInstance } from 'axios';
import { createResponseErrorHandler } from './apiInterceptors';
import { API_BASE } from './apiBase';

const api: AxiosInstance = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Response interceptor: 401 and 403 ACCOUNT_INACTIVE go back to /login,
// everything else is rejected to the caller (see apiInterceptors.ts).
api.interceptors.response.use((response) => response, createResponseErrorHandler());

export default api;
