// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Throwaway-identity enrollment of a pending remote backend (v2): generate a session (ADMIN),
 * show the paste-script ONCE, follow its state — pending with a 10-min countdown, expired,
 * used (the machine got its real cert) — and « Relaunch »: a new session, the old one dies.
 */
import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { ArrowPathIcon, KeyIcon } from '@heroicons/react/24/outline';
import { BTN_SECONDARY, BTN_PRIMARY } from '../../lib/ui';
import { useAuthStore } from '../../stores/authStore';
import { remoteApi, type ThrowawaySession, type ThrowawayView } from './vpnApi';
import { countdown, sessionStatus } from './throwawayCountdown';
import ThrowawayScript from './ThrowawayScript';

type ApiError = { response?: { data?: { code?: string } } };
const TONE = { PENDING: 'text-content-secondary', USED: 'text-green-300', EXPIRED: 'text-red-300', SUPERSEDED: 'text-content-muted' } as const;

interface Props { backendId: string; live?: ThrowawayView | null; autoStart?: boolean; onChange?: () => void }

export default function ThrowawayEnrollment({ backendId, live, autoStart = false, onChange }: Props) {
  const { t } = useTranslation('vpn');
  const isAdmin = useAuthStore((s) => s.user?.role === 'ADMIN');
  const [session, setSession] = useState<ThrowawaySession | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const mint = useMutation({
    mutationFn: () => remoteApi.throwaway(backendId),
    onSuccess: (s) => { setSession(s); onChange?.(); },
    onError: (e: ApiError) => toast.error(t(`throwaway.errors.${e.response?.data?.code ?? 'generic'}`, { defaultValue: t('remote.errors.generic') })),
  });
  const started = useRef(false);
  useEffect(() => {
    if (autoStart && isAdmin && !started.current) { started.current = true; mint.mutate(); }
  }, [autoStart, isAdmin, mint]);

  if (!isAdmin) return <p className="text-sm text-content-muted" data-testid="throwaway-admin-only">{t('throwaway.adminOnly')}</p>;
  const status = sessionStatus(session, live, now);
  const relaunchBtn = (
    <button type="button" className={`${status ? BTN_SECONDARY : BTN_PRIMARY} inline-flex items-center gap-1.5`} onClick={() => mint.mutate()} disabled={mint.isPending} data-testid="throwaway-generate">
      {status ? <ArrowPathIcon className={`h-4 w-4 ${mint.isPending ? 'animate-spin' : ''}`} /> : <KeyIcon className="h-4 w-4" />}
      {t(status ? 'throwaway.relaunch' : 'throwaway.generate')}
    </button>
  );
  if (!status) return <div className="space-y-3"><p className="text-sm text-content-secondary">{t('throwaway.intro')}</p>{relaunchBtn}</div>;
  return (
    <div className="space-y-4" data-testid="throwaway-enrollment">
      {session && status === 'PENDING' && <ThrowawayScript session={session} />}
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <span className={TONE[status]} data-testid="throwaway-status">
          {status === 'PENDING'
            ? t(session ? 'throwaway.status.PENDING' : 'throwaway.status.PENDING_HIDDEN', { left: countdown((session ?? live)!.expiresAt, now) })
            : t(`throwaway.status.${status}`)}
        </span>
        {status !== 'USED' && relaunchBtn}
      </div>
      {status === 'PENDING' && <p className="text-xs text-content-muted">{t('throwaway.relaunchHint')}</p>}
    </div>
  );
}
