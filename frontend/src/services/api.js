import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL
    ? `${import.meta.env.VITE_API_URL}/api`
    : '/api',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Response interceptor for error handling
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export default api;

// API functions
export const traefikApi = {
  getInstances: () => api.get('/traefik/instances'),
  getInstance: (id) => api.get(`/traefik/instances/${id}`),
  createInstance: (data) => api.post('/traefik/instances', data),
  updateInstance: (id, data) => api.put(`/traefik/instances/${id}`, data),
  updatePosition: (id, position) => api.patch(`/traefik/instances/${id}/position`, position),
  setParent: (id, parentId) => api.patch(`/traefik/instances/${id}/parent`, { parentId }),
  deleteInstance: (id) => api.delete(`/traefik/instances/${id}`),
  generateConfig: (id) => api.post(`/traefik/instances/${id}/generate-config`),
  deploy: (id) => api.post(`/traefik/instances/${id}/deploy`),
  start: (id) => api.post(`/traefik/instances/${id}/start`),
  stop: (id) => api.post(`/traefik/instances/${id}/stop`),
  // Update (pull latest image, recreate container)
  update: (id) => api.post(`/traefik/instances/${id}/update`),
  getVersion: (id) => api.get(`/traefik/instances/${id}/version`),
  getHierarchy: () => api.get('/traefik/hierarchy'),
  // Entry Points
  getEntryPoints: (id) => api.get(`/traefik/instances/${id}/entrypoints`),
  createEntryPoint: (id, data) => api.post(`/traefik/instances/${id}/entrypoints`, data),
  updateEntryPoint: (id, epId, data) => api.put(`/traefik/instances/${id}/entrypoints/${epId}`, data),
  deleteEntryPoint: (id, epId) => api.delete(`/traefik/instances/${id}/entrypoints/${epId}`),
  createDefaultEntryPoints: (id) => api.post(`/traefik/instances/${id}/entrypoints/defaults`),
  getConfigPreview: (id) => api.get(`/traefik/instances/${id}/config-preview`),
  // Pending changes
  getPendingChanges: () => api.get('/traefik/pending-changes'),
  applyInstance: (id) => api.post(`/traefik/instances/${id}/apply`),
  applyAll: () => api.post('/traefik/apply-all'),
  // Docker routes
  getDockerRoutes: (id) => api.get(`/traefik/instances/${id}/docker-routes`),
  getAllDockerRoutes: () => api.get('/traefik/docker-routes'),
  // WAF (NGINX + ModSecurity) management
  getWafStatus: (id) => api.get(`/traefik/instances/${id}/waf/status`),
  deployWaf: (id) => api.post(`/traefik/instances/${id}/waf/deploy`),
  undeployWaf: (id) => api.post(`/traefik/instances/${id}/waf/undeploy`),
  redeployWaf: (id) => api.post(`/traefik/instances/${id}/waf/redeploy`),
  getWafLogs: (id, lines = 100) => api.get(`/traefik/instances/${id}/waf/logs`, { params: { lines } }),
  updateWafSettings: (id, data) => api.patch(`/traefik/instances/${id}/waf/settings`, data),
  // WAF Exclusions
  getWafExclusions: (id) => api.get(`/traefik/instances/${id}/waf/exclusions`),
  updateWafExclusions: (id, exclusions) => api.put(`/traefik/instances/${id}/waf/exclusions`, { exclusions }),
  getWafExclusionPresets: () => api.get('/traefik/waf/exclusion-presets'),
};

export const domainApi = {
  getDomains: (params) => api.get('/domains', { params }),
  getDomain: (id) => api.get(`/domains/${id}`),
  createDomain: (data) => api.post('/domains', data),
  updateDomain: (id, data) => api.put(`/domains/${id}`, data),
  updatePosition: (id, position) => api.patch(`/domains/${id}/position`, position),
  assignToTraefik: (id, traefikId) => api.patch(`/domains/${id}/assign`, { traefikId }),
  deleteDomain: (id) => api.delete(`/domains/${id}`),
  // Wildcard SANs auto-detection
  analyzeWildcards: (id) => api.get(`/domains/${id}/wildcards/analyze`),
  syncWildcards: (id, options = {}) => api.post(`/domains/${id}/wildcards/sync`, options),
};

export const routeApi = {
  getRoutes: (params) => api.get('/routes', { params }),
  getRoute: (id) => api.get(`/routes/${id}`),
  createRoute: (data) => api.post('/routes', data),
  updateRoute: (id, data) => api.put(`/routes/${id}`, data),
  toggleRoute: (id) => api.patch(`/routes/${id}/toggle`),
  deleteRoute: (id) => api.delete(`/routes/${id}`),
};

export const serviceApi = {
  getServices: (params) => api.get('/services', { params }),
  getService: (id) => api.get(`/services/${id}`),
  createService: (data) => api.post('/services', data),
  updateService: (id, data) => api.put(`/services/${id}`, data),
  updatePosition: (id, position) => api.patch(`/services/${id}/position`, position),
  deleteService: (id) => api.delete(`/services/${id}`),
  checkHealth: (id) => api.post(`/services/${id}/health`),
  checkAllHealth: () => api.post('/services/health/all'),
};

export const ovhApi = {
  getCredentials: () => api.get('/ovh/credentials'),
  getCredential: (id) => api.get(`/ovh/credentials/${id}`),
  createCredential: (data) => api.post('/ovh/credentials', data),
  updateCredential: (id, data) => api.put(`/ovh/credentials/${id}`, data),
  deleteCredential: (id) => api.delete(`/ovh/credentials/${id}`),
  testConnection: (id) => api.post(`/ovh/credentials/${id}/test`),
  listDomains: (id) => api.get(`/ovh/credentials/${id}/domains`),
  syncDomain: (domainId) => api.post(`/ovh/sync/${domainId}`),
};

export const dnsApi = {
  getRecords: (domainId) => api.get(`/dns/domain/${domainId}`),
  createRecord: (data) => api.post('/dns', data),
  updateRecord: (id, data) => api.put(`/dns/${id}`, data),
  deleteRecord: (id) => api.delete(`/dns/${id}`),
  toggleTraefik: (id) => api.patch(`/dns/${id}/traefik`),
};

export const systemApi = {
  getStats: () => api.get('/system/stats'),
  getAuditLogs: (params) => api.get('/system/audit', { params }),
  getPreferences: () => api.get('/system/preferences'),
  updatePreferences: (data) => api.put('/system/preferences', data),
  // Validation
  getRouteConflicts: (instanceId) => api.get('/system/validation/conflicts', { params: { instanceId } }),
  getRouteIssues: (instanceId) => api.get('/system/validation/issues', { params: { instanceId } }),
  validatePreDeploy: (instanceId) => api.get(`/system/validation/pre-deploy/${instanceId}`),
  // Backups
  getBackups: () => api.get('/system/backups'),
  createBackup: () => api.post('/system/backups'),
  getBackup: (name) => api.get(`/system/backups/${name}`),
  deleteBackup: (name) => api.delete(`/system/backups/${name}`),
  // Scheduler
  getSchedulerStatus: () => api.get('/system/scheduler/status'),
  triggerBackup: () => api.post('/system/scheduler/backup'),
  triggerCertRenewal: () => api.post('/system/scheduler/cert-renewal'),
  getExpiringCerts: (days = 30) => api.get('/system/certificates/expiring', { params: { days } }),
};

export const dynhostApi = {
  getPublicIp: () => api.get('/dynhost/ip'),
  getSchedulerStatus: () => api.get('/dynhost/scheduler/status'),
  getAll: () => api.get('/dynhost'),
  getConfig: (domainId) => api.get(`/dynhost/domain/${domainId}`),
  saveConfig: (domainId, data) => api.post(`/dynhost/domain/${domainId}`, data),
  deleteConfig: (domainId) => api.delete(`/dynhost/domain/${domainId}`),
  testUpdate: (domainId) => api.post(`/dynhost/domain/${domainId}/test`),
};

export const certificateApi = {
  getStatus: () => api.get('/certificates/status'),
  initMkcert: () => api.post('/certificates/init'),
  getCaRootInfo: () => api.get('/certificates/ca-root/info'),
  downloadCaRoot: () => api.get('/certificates/ca-root', { responseType: 'blob' }),
  getAll: () => api.get('/certificates'),
  getCertificate: (domainId) => api.get(`/certificates/domain/${domainId}`),
  generateCertificate: (domainId) => api.post(`/certificates/domain/${domainId}/generate`),
  deleteCertificate: (domainId) => api.delete(`/certificates/domain/${domainId}`),
  checkLocal: (domainName) => api.get(`/certificates/check-local/${domainName}`),
};

export const importApi = {
  preview: (config, traefikId) => api.post('/import/yaml', { config, traefikId, dryRun: true }),
  import: (config, traefikId) => api.post('/import/yaml', { config, traefikId, dryRun: false }),
  export: (traefikId) => api.get('/import/yaml/export', { params: { traefikId } }),
};

export const middlewareApi = {
  getPresets: () => api.get('/middlewares/presets'),
  getPreset: (name) => api.get(`/middlewares/presets/${name}`),
  createPreset: (data) => api.post('/middlewares/presets', data),
  updatePreset: (name, data) => api.put(`/middlewares/presets/${name}`, data),
  deletePreset: (name) => api.delete(`/middlewares/presets/${name}`),
};

export const canvasApi = {
  // Get full canvas state
  getState: () => api.get('/canvas/state'),
  // Update full canvas state
  updateState: (state) => api.put('/canvas/state', state),
  // Get all connection states
  getConnections: () => api.get('/canvas/connections'),
  // Toggle a connection
  toggleConnection: (edgeId, enabled) => api.put(`/canvas/connections/${edgeId}`, { enabled }),
  // Remove a connection state
  removeConnection: (edgeId) => api.delete(`/canvas/connections/${edgeId}`),
  // Get internet node settings
  getInternetNode: () => api.get('/canvas/internet'),
  // Update internet node settings
  updateInternetNode: (data) => api.put('/canvas/internet', data),
};

export const settingsApi = {
  // Get application settings
  getSettings: () => api.get('/settings'),
  // Update application settings
  updateSettings: (data) => api.put('/settings', data),
  // Update ACME email specifically
  updateAcmeEmail: (email) => api.patch('/settings/acme-email', { email }),
  // Check ACME configuration status
  getAcmeStatus: () => api.get('/settings/acme-status'),
};

export const apiKeysApi = {
  // Get all API keys
  list: () => api.get('/api-keys'),
  // Get a single API key
  get: (id) => api.get(`/api-keys/${id}`),
  // Create a new API key
  create: (data) => api.post('/api-keys', data),
  // Update an API key
  update: (id, data) => api.patch(`/api-keys/${id}`, data),
  // Toggle API key active state
  toggle: (id) => api.patch(`/api-keys/${id}/toggle`),
  // Delete (revoke) an API key
  delete: (id) => api.delete(`/api-keys/${id}`),
  // Get available scopes
  getScopes: () => api.get('/api-keys/scopes/available'),
};

export const notificationsApi = {
  // Channels
  listChannels: () => api.get('/notifications/channels'),
  getChannel: (id) => api.get(`/notifications/channels/${id}`),
  createChannel: (data) => api.post('/notifications/channels', data),
  updateChannel: (id, data) => api.patch(`/notifications/channels/${id}`, data),
  toggleChannel: (id) => api.patch(`/notifications/channels/${id}/toggle`),
  deleteChannel: (id) => api.delete(`/notifications/channels/${id}`),
  testChannel: (id) => api.post(`/notifications/channels/${id}/test`),
  // Events & Logs
  getEvents: () => api.get('/notifications/events'),
  getLogs: (params) => api.get('/notifications/logs', { params }),
  clearLogs: (olderThanDays = 30) => api.delete('/notifications/logs', { params: { olderThanDays } }),
  // Stats
  getStats: () => api.get('/notifications/stats'),
};

export const containerUpdatesApi = {
  // Config
  getConfig: () => api.get('/container-updates/config'),
  updateConfig: (data) => api.patch('/container-updates/config', data),
  // Manual operations
  checkAll: () => api.post('/container-updates/check'),
  checkInstance: (instanceId) => api.post(`/container-updates/check/${instanceId}`),
  updateInstance: (instanceId) => api.post(`/container-updates/update/${instanceId}`),
  // Logs & status
  getLogs: (params) => api.get('/container-updates/logs', { params }),
  getPending: () => api.get('/container-updates/pending'),
  getStatus: () => api.get('/container-updates/status'),
  clearLogs: () => api.delete('/container-updates/logs'),
  // Presets
  getSchedules: () => api.get('/container-updates/schedules'),
};

export const usersApi = {
  // Current user
  getMe: () => api.get('/users/me').then(r => r.data),
  // Roles info
  getRoles: () => api.get('/users/roles').then(r => r.data),
  // Admin operations
  list: (params) => api.get('/users', { params }).then(r => r.data),
  get: (id) => api.get(`/users/${id}`).then(r => r.data),
  create: (data) => api.post('/users', data).then(r => r.data),
  update: (id, data) => api.put(`/users/${id}`, data).then(r => r.data),
  delete: (id) => api.delete(`/users/${id}`).then(r => r.data),
  // Approval workflow
  approve: (id, role) => api.post(`/users/${id}/approve`, { role }).then(r => r.data),
  reject: (id) => api.post(`/users/${id}/reject`).then(r => r.data),
  // Stats
  getStats: () => api.get('/users/stats/summary').then(r => r.data),
};
