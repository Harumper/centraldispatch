// SPDX-License-Identifier: AGPL-3.0-or-later
/** Quick-actions card of the dashboard (Q3): static links, no data. Six since the dashboard lot (+ service, backend, settings). */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Squares2X2Icon, ServerStackIcon, GlobeAltIcon, CubeIcon, CircleStackIcon, Cog6ToothIcon } from '@heroicons/react/24/outline';

type Icon = React.ComponentType<{ className?: string }>;

/** One action — the card the first three always used (same classes), shared by all six. */
function QuickAction({ to, icon: Icon, tint, title, desc }: { to: string; icon: Icon; tint: string; title: string; desc: string }) {
  return (
    <Link to={to} className="flex items-center p-4 bg-surface-tertiary rounded-lg hover:bg-surface-tertiary transition-colors min-w-0" data-testid={`quick-action-${to}`}>
      <Icon className={`h-8 w-8 ${tint} mr-4 shrink-0`} />
      <div className="min-w-0">
        <p className="text-content-primary font-medium">{title}</p>
        <p className="text-content-secondary text-sm">{desc}</p>
      </div>
    </Link>
  );
}

const ACTIONS: ReadonlyArray<{ to: string; icon: Icon; tint: string; key: string }> = [
  { to: '/canvas', icon: Squares2X2Icon, tint: 'text-link', key: 'openCanvas' },
  { to: '/containers', icon: ServerStackIcon, tint: 'text-cat-purple-accent', key: 'addInstance' },
  { to: '/domains', icon: GlobeAltIcon, tint: 'text-cat-green-accent', key: 'addDomain' },
  { to: '/services/new', icon: CubeIcon, tint: 'text-cat-cyan-accent', key: 'addService' },
  { to: '/backends/new', icon: CircleStackIcon, tint: 'text-cat-amber-accent', key: 'addBackend' },
  { to: '/settings', icon: Cog6ToothIcon, tint: 'text-content-secondary', key: 'settings' },
];

export default function QuickActionsCard() {
  const { t } = useTranslation(['dashboard']);
  return (
    <div className="bg-surface-secondary rounded-xl p-6 border border-border">
      <h2 className="text-lg font-semibold text-content-primary mb-4">{t('dashboard:quickActions.title')}</h2>
      {/* six cards: two columns when there is room, one on a narrow screen */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {ACTIONS.map((a) => (
          <QuickAction key={a.to} to={a.to} icon={a.icon} tint={a.tint} title={t(`dashboard:quickActions.${a.key}`)} desc={t(`dashboard:quickActions.${a.key}Desc`)} />
        ))}
      </div>
    </div>
  );
}
