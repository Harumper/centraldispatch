import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { XMarkIcon, ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import WafSection from '../containers/WafSection';
import WafEnableEmptyState from '../containers/WafEnableEmptyState';
import WafEventsLog from './WafEventsLog';
import { useConfirm } from '../../components/ConfirmModal';
import type { TraefikInstance } from '../../types';

interface WafDrawerProps {
  instance: TraefikInstance;
  onClose: () => void;
}

/**
 * Detail drawer of the /waf overview (C6) — a pure CONTAINER: the content is
 * WafSection (badge, config grid, exclusions, actions), exactly what the
 * instance tab renders. Same ['waf-status', id] cache: opening the drawer
 * does not refetch what the row already has. Close guards against losing
 * unsaved exclusion edits (dirty state reported by WafExclusionsPanel).
 */
export default function WafDrawer({ instance, onClose }: WafDrawerProps) {
  const { t } = useTranslation(['waf', 'common']);
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [dirty, setDirty] = useState(false);
  // Keep the guard in a ref so the Escape listener sees the latest dirty flag.
  const attemptCloseRef = useRef<() => void>(() => {});

  const attemptClose = async () => {
    if (dirty && !(await confirm({
      title: t('waf:drawer.unsavedTitle'),
      message: t('waf:drawer.unsavedText'),
      confirmLabel: t('waf:drawer.unsavedConfirm'),
      variant: 'warning',
    }))) return;
    onClose();
  };
  attemptCloseRef.current = attemptClose;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') attemptCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onRefresh = () => {
    queryClient.invalidateQueries({ queryKey: ['traefik-instance', instance.id] });
    queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
  };

  return (
    <div className="fixed inset-0 z-50">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50" onClick={attemptClose} />
      {/* Panel */}
      <div className="absolute inset-y-0 right-0 w-full max-w-2xl bg-surface-primary border-l border-border shadow-2xl overflow-y-auto">
        <div className="sticky top-0 z-10 bg-surface-primary border-b border-border px-6 py-4 flex items-center justify-between">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-content-primary truncate">{instance.name}</h2>
            <Link to={`/containers/${instance.id}`} className="inline-flex items-center gap-1 text-xs text-primary-400 hover:text-primary-300">
              {t('waf:drawer.openInstance')} <ArrowTopRightOnSquareIcon className="h-3 w-3" />
            </Link>
          </div>
          <button onClick={attemptClose} className="p-1.5 text-content-secondary hover:text-content-primary rounded-lg hover:bg-surface-tertiary" aria-label={t('common:close', 'Close')}>
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>
        <div className="p-6">
          {/* Same composition as InstanceDetail's WAF tab: enable CTA when off. */}
          {instance.wafEnabled ? (
            <>
              <WafSection instance={instance} onRefresh={onRefresh} onDirtyChange={setDirty} />
              {/* C7: ModSecurity events — only meaningful once a container exists */}
              {instance.wafContainerName && <WafEventsLog instanceId={instance.id} />}
            </>
          ) : (
            <WafEnableEmptyState instanceId={instance.id} onEnabled={onRefresh} />
          )}
        </div>
      </div>
    </div>
  );
}
