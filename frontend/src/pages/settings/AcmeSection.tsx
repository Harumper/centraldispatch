import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { settingsApi, ovhApi } from '../../services/api';
import { CheckCircleIcon, ExclamationTriangleIcon, ShieldCheckIcon, EnvelopeIcon, GlobeAltIcon, ServerIcon } from '@heroicons/react/24/outline';
import type { OvhCredential, AppSettings, AcmeChallengeType, DnsProviderType } from '../../types/models';

interface AcmeStatus { configured: boolean }

const inputClass = 'w-full bg-surface-tertiary border border-border-secondary rounded-lg px-4 py-2 text-content-primary focus:ring-2 focus:ring-primary-500';

export default function AcmeSection() {
  const queryClient = useQueryClient();
  const [acmeEmail, setAcmeEmail] = useState('');
  const [acmeEmailEditing, setAcmeEmailEditing] = useState(false);
  const [challengeType, setChallengeType] = useState<AcmeChallengeType>('HTTP');
  const [dnsProvider, setDnsProvider] = useState<DnsProviderType | ''>('');
  const [dnsDelayBeforeCheck, setDnsDelayBeforeCheck] = useState<number>(30);
  const [dnsResolvers, setDnsResolvers] = useState('8.8.8.8:53, 1.1.1.1:53');
  const [ovhCredentialId, setOvhCredentialId] = useState('');
  const [dnsSettingsEditing, setDnsSettingsEditing] = useState(false);

  const { data: ovhCredentials } = useQuery<OvhCredential[]>({
    queryKey: ['ovh-credentials'],
    queryFn: () => ovhApi.getCredentials().then((res) => res.data),
  });
  const { data: appSettings } = useQuery<AppSettings>({
    queryKey: ['app-settings'],
    queryFn: () => settingsApi.getSettings().then((res) => res.data),
  });
  const { data: acmeStatus } = useQuery<AcmeStatus>({
    queryKey: ['acme-status'],
    queryFn: () => settingsApi.getAcmeStatus().then((res) => res.data),
  });

  useEffect(() => {
    if (!appSettings) return;
    if (appSettings.acmeEmail && !acmeEmailEditing) setAcmeEmail(appSettings.acmeEmail);
    if (!dnsSettingsEditing) {
      if (appSettings.acmeChallengeType) setChallengeType(appSettings.acmeChallengeType);
      if (appSettings.dnsProvider) setDnsProvider(appSettings.dnsProvider);
      if (appSettings.dnsDelayBeforeCheck) setDnsDelayBeforeCheck(appSettings.dnsDelayBeforeCheck);
      if (appSettings.dnsResolvers) setDnsResolvers(appSettings.dnsResolvers.join(', '));
      if (appSettings.ovhCredentialId) setOvhCredentialId(appSettings.ovhCredentialId);
    }
  }, [appSettings]); // eslint-disable-line react-hooks/exhaustive-deps

  const updateAcmeEmailMutation = useMutation({
    mutationFn: (email: string) => settingsApi.updateAcmeEmail(email),
    onSuccess: () => {
      toast.success('ACME email updated successfully');
      setAcmeEmailEditing(false);
      queryClient.invalidateQueries({ queryKey: ['app-settings'] });
      queryClient.invalidateQueries({ queryKey: ['acme-status'] });
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || 'Failed to update ACME email'),
  });

  const updateDnsSettingsMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => settingsApi.updateSettings(data),
    onSuccess: () => {
      toast.success('ACME challenge settings updated');
      setDnsSettingsEditing(false);
      queryClient.invalidateQueries({ queryKey: ['app-settings'] });
      queryClient.invalidateQueries({ queryKey: ['acme-status'] });
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || 'Failed to update settings'),
  });

  const handleSaveDnsSettings = () => {
    const resolversArray = dnsResolvers.split(',').map((r) => r.trim()).filter(Boolean);
    updateDnsSettingsMutation.mutate({
      acmeChallengeType: challengeType,
      dnsProvider: challengeType === 'DNS' ? dnsProvider : null,
      dnsDelayBeforeCheck: dnsDelayBeforeCheck || 30,
      dnsResolvers: resolversArray,
      ovhCredentialId: (challengeType === 'DNS' && dnsProvider === 'OVH') ? ovhCredentialId : null,
    });
  };

  const setEditingField = <T,>(setter: (v: T) => void) => (value: T) => {
    setter(value);
    setDnsSettingsEditing(true);
  };

  return (
    <div>
      <h2 className="text-lg font-semibold text-content-primary mb-4 flex items-center">
        <ShieldCheckIcon className="h-5 w-5 mr-2 text-green-400" />
        ACME / Let&apos;s Encrypt
      </h2>

      <div className={`mb-4 p-3 rounded-lg flex items-center ${
        acmeStatus?.configured ? 'bg-green-500/10 border border-green-500/30' : 'bg-yellow-500/10 border border-yellow-500/30'
      }`}>
        {acmeStatus?.configured ? (
          <><CheckCircleIcon className="h-5 w-5 text-green-400 mr-2" /><span className="text-green-400">ACME is configured and ready for Let&apos;s Encrypt certificates</span></>
        ) : (
          <><ExclamationTriangleIcon className="h-5 w-5 text-yellow-400 mr-2" /><span className="text-yellow-400">Please configure an email address to use Let&apos;s Encrypt certificates</span></>
        )}
      </div>

      <div className="space-y-4">
        <div>
          <label className="block text-sm text-content-secondary mb-2 flex items-center">
            <EnvelopeIcon className="h-4 w-4 mr-1" />ACME Email Address
          </label>
          <p className="text-xs text-content-muted mb-2">
            This email will be used for Let&apos;s Encrypt certificate registration and expiration notifications.
          </p>
          <div className="flex gap-3">
            <input type="email" value={acmeEmail}
              onChange={(e) => { setAcmeEmail(e.target.value); setAcmeEmailEditing(true); }}
              placeholder="admin@yourdomain.com"
              className={`flex-1 bg-surface-tertiary border border-border-secondary rounded-lg px-4 py-2 text-content-primary focus:ring-2 focus:ring-primary-500 focus:border-transparent`}
            />
            <button onClick={() => updateAcmeEmailMutation.mutate(acmeEmail)}
              disabled={!acmeEmail || updateAcmeEmailMutation.isPending || acmeEmail === appSettings?.acmeEmail}
              className="px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:bg-surface-tertiary disabled:text-content-muted text-content-primary rounded-lg transition-colors">
              {updateAcmeEmailMutation.isPending ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>

        <div className="pt-4 border-t border-border">
          <label className="block text-sm text-content-secondary mb-2 flex items-center">
            <ServerIcon className="h-4 w-4 mr-1" />Challenge Type
          </label>
          <p className="text-xs text-content-muted mb-3">
            HTTP challenge requires port 80 open. DNS challenge works behind firewalls but requires DNS provider API.
          </p>
          <div className="flex gap-4 mb-4">
            {(['HTTP', 'DNS'] as const).map((type) => (
              <label key={type} className={`flex-1 p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                challengeType === type ? 'border-primary-500 bg-primary-500/10' : 'border-border-secondary hover:border-border-secondary'
              }`}>
                <input type="radio" name="challengeType" value={type} checked={challengeType === type}
                  onChange={() => { setChallengeType(type); setDnsSettingsEditing(true); }} className="sr-only" />
                <div className="flex items-center mb-2">
                  {type === 'HTTP'
                    ? <GlobeAltIcon className="h-5 w-5 text-blue-400 mr-2" />
                    : <ServerIcon className="h-5 w-5 text-green-400 mr-2" />}
                  <span className="text-content-primary font-medium">{type === 'HTTP' ? 'HTTP-01' : 'DNS-01'}</span>
                </div>
                <p className="text-xs text-content-secondary">
                  {type === 'HTTP'
                    ? 'Standard challenge via port 80. Simple but requires public access.'
                    : 'Challenge via DNS TXT records. Works behind firewalls, supports wildcards.'}
                </p>
              </label>
            ))}
          </div>

          {challengeType === 'DNS' && (
            <div className="bg-surface-tertiary/50 rounded-lg p-4 space-y-4">
              <div>
                <label className="block text-sm text-content-secondary mb-2">DNS Provider</label>
                <select value={dnsProvider}
                  onChange={(e) => setEditingField(setDnsProvider)(e.target.value as DnsProviderType | '')}
                  className={inputClass}>
                  <option value="">Select a provider...</option>
                  <option value="OVH">OVH</option>
                  <option value="CLOUDFLARE">Cloudflare</option>
                  <option value="ROUTE53">AWS Route 53</option>
                  <option value="DIGITALOCEAN">DigitalOcean</option>
                  <option value="GANDI">Gandi</option>
                </select>
              </div>
              {dnsProvider === 'OVH' && (
                <div>
                  <label className="block text-sm text-content-secondary mb-2">OVH Credential</label>
                  <select value={ovhCredentialId}
                    onChange={(e) => setEditingField(setOvhCredentialId)(e.target.value)}
                    className={inputClass}>
                    <option value="">Select OVH credential...</option>
                    {ovhCredentials?.map((cred) => (
                      <option key={cred.id} value={cred.id}>{cred.name} ({cred.endpoint})</option>
                    ))}
                  </select>
                  {(!ovhCredentials || ovhCredentials.length === 0) && (
                    <p className="text-xs text-yellow-400 mt-1">No OVH credentials configured. Add one in the OVH Credentials page.</p>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-content-secondary mb-2">Delay Before Check (seconds)</label>
                  <input type="number" value={dnsDelayBeforeCheck} min="0" max="300"
                    onChange={(e) => setEditingField(setDnsDelayBeforeCheck)(parseInt(e.target.value) || 0)}
                    className={inputClass} />
                </div>
                <div>
                  <label className="block text-sm text-content-secondary mb-2">DNS Resolvers</label>
                  <input type="text" value={dnsResolvers} placeholder="8.8.8.8:53, 1.1.1.1:53"
                    onChange={(e) => setEditingField(setDnsResolvers)(e.target.value)}
                    className={inputClass} />
                </div>
              </div>
            </div>
          )}

          <div className="mt-4 flex justify-end">
            <button onClick={handleSaveDnsSettings}
              disabled={!dnsSettingsEditing || updateDnsSettingsMutation.isPending || (challengeType === 'DNS' && !dnsProvider)}
              className="px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:bg-surface-tertiary disabled:text-content-muted text-content-primary rounded-lg transition-colors">
              {updateDnsSettingsMutation.isPending ? 'Saving...' : 'Save Challenge Settings'}
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-border">
          <div className="flex items-center justify-between py-2">
            <span className="text-content-secondary text-sm">ACME Server</span>
            <span className="text-content-primary text-xs font-mono truncate ml-2">{appSettings?.acmeServer || 'letsencrypt.org'}</span>
          </div>
          <div className="flex items-center justify-between py-2">
            <span className="text-content-secondary text-sm">Cert Resolver</span>
            <span className="text-content-primary text-sm">{appSettings?.defaultCertResolver || 'letsencrypt'}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
