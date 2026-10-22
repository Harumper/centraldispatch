// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { GlobeAltIcon, ServerStackIcon, ShieldCheckIcon } from '@heroicons/react/24/outline';
import InternetPlanet from '../InternetPlanet';

/**
 * Static topology diagrams in the canvas visual language (same borders/tints as the canvas
 * nodes: emerald Internet + planet, purple Master, blue dispatchers, amber WAF, grey domains).
 * Explanatory only: no React Flow, no API call, no interaction.
 */
export type TopologyVariant = 'master' | 'dispatchers';

function Box({ className, children, testId }: { className: string; children: ReactNode; testId?: string }) {
  return <div className={`rounded-lg border-2 px-3 py-2 text-xs font-semibold text-content-primary flex items-center gap-2 ${className}`} data-testid={testId}>{children}</div>;
}
const Link = () => <div className="mx-auto h-4 w-px bg-gray-500" aria-hidden="true" />;
function Domain({ name }: { name: string }) {
  return <Box className="border-border bg-surface-secondary/40 font-normal" testId="diagram-domain"><GlobeAltIcon className="h-4 w-4 text-green-400" /> {name}</Box>;
}

export default function TopologyDiagram({ variant }: { variant: TopologyVariant }) {
  const { t } = useTranslation(['setup']);
  return (
    <figure className="rounded-lg border border-border bg-surface-primary/60 p-4" data-testid={`topology-${variant}`} aria-label={t(`setup:diagram.${variant}Caption`)}>
      <div className="flex flex-col items-center">
        <Box className="border-emerald-500 bg-gradient-to-br from-emerald-900/30 to-emerald-950/50" testId="diagram-internet">
          <InternetPlanet className="h-5 w-5" testId="diagram-planet" /> {t('setup:diagram.internet')}
        </Box>
        <Link />
        <Box className="border-purple-500 bg-purple-500/10" testId="diagram-master"><ServerStackIcon className="h-4 w-4 text-link" /> {t('setup:diagram.master')}</Box>
        <Link />
        {variant === 'master' ? (
          <div className="flex flex-wrap justify-center gap-2"><Domain name="app.example.com" /><Domain name="cloud.example.com" /></div>
        ) : (
          <div className="flex flex-wrap justify-center items-start gap-4">
            <div className="flex flex-col items-center"><Domain name="www.example.com" /></div>
            {['A', 'B'].map((n) => (
              <div key={n} className="flex flex-col items-center">
                <Box className="border-blue-500 bg-blue-500/10" testId="diagram-dispatcher"><ServerStackIcon className="h-4 w-4 text-link" /> {t('setup:diagram.dispatcher', { name: n })}</Box>
                <span className="mt-1 inline-flex items-center gap-1 rounded border border-amber-500 bg-amber-500/10 px-1.5 py-0.5 text-[0.625rem] text-warning" data-testid="diagram-waf"><ShieldCheckIcon className="h-3 w-3" /> WAF</span>
                <Link />
                <Domain name={n === 'A' ? 'erp.example.com' : 'nas.example.com'} />
              </div>
            ))}
          </div>
        )}
      </div>
      <figcaption className="mt-3 text-center text-xs text-content-muted">{t(`setup:diagram.${variant}Caption`)}</figcaption>
    </figure>
  );
}
