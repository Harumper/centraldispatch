// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings › DNS server — the Technitium resolver's settings, in two groups: Resolution (upstream forwarders, local
 * suffixes; the Technitium UI linked there) and Split-DNS / LAN (the wildcard target IP, the LAN ranges). The settings
 * socle's primitives (SettingsSection, FormGrid, ListEditor, SaveBar) with the server's rules PRE-checked inline
 * (lib/settingsValidation). ONE save, unchanged: PUT /settings { dnsForwarders, dnsLocalSuffixes, localDnsTargetIp,
 * lanRanges }.
 */
import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation, Trans } from 'react-i18next';
import toast from 'react-hot-toast';
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import { settingsApi } from '../../services/api';
import type { AxiosError, AxiosResponse } from 'axios';
import type { AppSettings } from '../../types/models';
import SettingsSection, { SettingsStack } from '../../components/settings/SettingsSection';
import FormGrid, { FormRow } from '../../components/settings/FormGrid';
import ListEditor from '../../components/settings/ListEditor';
import SaveBar from '../../components/settings/SaveBar';
import { INPUT_CLASS_FORM } from '../../lib/ui';
import { isForwarder, isIp, isIpRange, isSuffix } from '../../lib/settingsValidation';

export default function DnsSettingsSection() {
  const { t } = useTranslation(['settings', 'common']);
  const qc = useQueryClient();
  const [forwarders, setForwarders] = useState<string[]>([]);
  const [suffixes, setSuffixes] = useState<string[]>([]);
  const [targetIp, setTargetIp] = useState('');
  const [lanRanges, setLanRanges] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);

  const { data: settings } = useQuery<AppSettings>({
    queryKey: ['app-settings'],
    queryFn: () => settingsApi.getSettings().then((r: AxiosResponse) => r.data),
  });

  const load = (s: AppSettings) => {
    setForwarders(s.dnsForwarders || []);
    setSuffixes(s.dnsLocalSuffixes || []);
    setTargetIp(s.localDnsTargetIp || '');
    setLanRanges(s.lanRanges || []);
  };
  useEffect(() => { if (settings && !dirty) load(settings); }, [settings, dirty]);

  const saveMut = useMutation({
    mutationFn: (data: Partial<AppSettings>) => settingsApi.updateSettings(data as Record<string, unknown>),
    onSuccess: () => {
      toast.success(t('settings:dnsConfig.saved'));
      qc.invalidateQueries({ queryKey: ['app-settings'] });
      setDirty(false);
    },
    onError: (e: AxiosError<{ error?: string }>) =>
      toast.error(e.response?.data?.error || t('common:errors.saveFailed')),
  });

  const handleSave = () => {
    saveMut.mutate({
      dnsForwarders: forwarders,
      dnsLocalSuffixes: suffixes,
      localDnsTargetIp: targetIp.trim() || null,
      lanRanges,
    });
  };

  const e = (k: string, p?: Record<string, unknown>) => t(`settings:dnsConfig.errors.${k}`, p);
  const forwardersError = (vs: string[]) => (vs.length > 8 ? e('forwardersMax', { max: 8 }) : null);
  const suffixesError = (vs: string[]) => (vs.length > 32 ? e('suffixesMax', { max: 32 }) : null);
  const lanError = (vs: string[]) => (vs.length === 0 ? e('lanMin') : vs.length > 32 ? e('lanMax', { max: 32 }) : null);
  const ipError = targetIp.trim() && !isIp(targetIp.trim()) ? e('ip') : null;
  const blocked = !!(forwardersError(forwarders) || suffixesError(suffixes) || lanError(lanRanges) || ipError);
  const set = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setDirty(true); };

  return (
    <SettingsStack>
      <SettingsSection title={t('settings:dnsConfig.groups.resolution')} help={t('settings:dnsConfig.groups.resolutionHelp')} testId="dns-resolution"
        actions={
          <a href={`http://${window.location.hostname}:23080`} target="_blank" rel="noreferrer" data-testid="technitium-ui-link"
            className="inline-flex items-center gap-1.5 text-sm text-link hover:text-link-hover">
            {t('settings:dnsTab.technitiumUi')} <ArrowTopRightOnSquareIcon className="h-4 w-4" />
          </a>
        }>
        <FormGrid>
          <FormRow id="dns-forwarders" label={t('settings:dnsConfig.forwarders')} hint={t('settings:dnsConfig.forwardersHint')}>
            <ListEditor id="dns-forwarders" values={forwarders} onChange={set(setForwarders)} placeholder={t('settings:dnsConfig.forwardersPlaceholder')}
              validate={(v, vs) => (!isForwarder(v) ? e('forwarder') : vs.length >= 8 ? e('forwardersMax', { max: 8 }) : null)} validateList={forwardersError} />
          </FormRow>
          <FormRow id="dns-suffixes" label={t('settings:dnsConfig.suffixes')} hint={t('settings:dnsConfig.suffixesHint')}>
            <ListEditor id="dns-suffixes" values={suffixes} onChange={set(setSuffixes)} placeholder={t('settings:dnsConfig.suffixesPlaceholder')}
              validate={(v, vs) => (!isSuffix(v) ? e('suffix') : vs.length >= 32 ? e('suffixesMax', { max: 32 }) : null)} validateList={suffixesError} />
          </FormRow>
        </FormGrid>
        <p className="text-xs text-content-muted">{t('settings:dnsTab.perDomainNote')}</p>
      </SettingsSection>

      <SettingsSection title={t('settings:dnsConfig.groups.split')} help={t('settings:dnsConfig.groups.splitHelp')} testId="dns-split">
        <FormGrid>
          <FormRow id="local-dns-target-ip" label={t('settings:dnsConfig.targetIp')} error={ipError}
            hint={<><Trans i18nKey="settings:dnsConfig.targetIpHint" components={{ mono: <span className="font-mono" /> }} />
              {settings?.metricsScrapeHost ? <>{' '}<Trans i18nKey="settings:dnsConfig.targetIpSuggested" values={{ ip: settings.metricsScrapeHost }} components={{ mono: <span className="font-mono" /> }} /></> : null}</>}>
            <input id="local-dns-target-ip" type="text" value={targetIp} placeholder={t('settings:dnsConfig.targetIpPlaceholder')}
              onChange={(ev) => { setTargetIp(ev.target.value); setDirty(true); }} className={`${INPUT_CLASS_FORM} font-mono`} aria-invalid={!!ipError || undefined} />
          </FormRow>
          <FormRow id="dns-lan-ranges" label={t('settings:dnsConfig.lanRanges')} hint={t('settings:dnsConfig.lanRangesHint')}>
            <ListEditor id="dns-lan-ranges" values={lanRanges} onChange={set(setLanRanges)} placeholder={t('settings:dnsConfig.lanRangesPlaceholder')}
              validate={(v, vs) => (!isIpRange(v) ? e('lanRange') : vs.length >= 32 ? e('lanMax', { max: 32 }) : null)} validateList={lanError} />
          </FormRow>
        </FormGrid>
        {/* The page's ONE save (both groups): the payload is unchanged */}
        <SaveBar dirty={dirty} pending={saveMut.isPending} disabled={blocked} onSave={handleSave}
          onReset={() => { if (settings) { load(settings); setDirty(false); } }} />
      </SettingsSection>
    </SettingsStack>
  );
}
