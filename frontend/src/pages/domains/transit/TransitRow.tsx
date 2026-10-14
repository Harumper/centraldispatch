// SPDX-License-Identifier: AGPL-3.0-or-later
/** Vue transit TLS, lot T2 — one path (service × backend), left → right, stacked on narrow screens. */
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { axisBGaps, type TransitNode, type TransitPath, type TransitSegment } from '../../../lib/transitPath';
import { useFeatures } from '../../../hooks/useFeatures';
import { GAP_CLS, STATE_LOOK } from './transitStyles';

function NodeChip({ node }: { node: TransitNode }) {
  const { t } = useTranslation('domains');
  const features = useFeatures();
  return (
    <div className="min-w-0 rounded-lg border border-border bg-surface-tertiary px-3 py-2 text-sm" data-testid={`transit-node-${node.kind}`}>
      <p className="text-xs uppercase tracking-wide text-content-muted">{t(`transit.nodes.${node.kind}`)}</p>
      <p className="text-content-primary [overflow-wrap:anywhere]">{node.name}</p>
      {node.kind !== 'internet' && (node.terminates
        ? <p className="mt-1 text-xs text-green-300" data-testid="transit-terminates">
            {t('transit.terminates')}
            {node.cert && <> · {t(`transit.owner.${node.cert.owner}`)}{node.cert.mode && <> · {t(`transit.mode.${node.cert.mode}`)}</>}{node.cert.custody && <> · {t(`transit.custody.${node.cert.custody}`)}</>}</>}
          </p>
        : <p className="mt-1 text-xs text-content-muted">{t('transit.crossed')}</p>)}
      {node.endpoint && (
        <p className="mt-1 flex flex-wrap gap-1 text-xs">
          <span className="rounded px-1.5 py-0.5 bg-surface-secondary text-content-secondary">{t(`transit.location.${node.endpoint.location}`)}</span>
          {/* Pro: only when the edition carries the cert agents */}
          {features.agent && node.endpoint.agent && <span className="rounded px-1.5 py-0.5 bg-purple-500/20 text-purple-300" data-testid="transit-agent">{t('transit.agent')}</span>}
        </p>
      )}
    </div>
  );
}

function SegmentPill({ segment, gap }: { segment: TransitSegment; gap: boolean }) {
  const { t } = useTranslation('domains');
  const look = STATE_LOOK[segment.state];
  return (
    <div className="flex items-center justify-center gap-1 self-center md:self-auto">
      <span className="text-content-muted md:hidden" aria-hidden="true">↓</span>
      <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs ${look.cls} ${gap ? GAP_CLS : ''}`}
        data-testid={`transit-seg-${segment.state}`} data-gap={gap || undefined} title={segment.notes.map((n) => t(`transit.notes.${n}`)).join(' · ') || undefined}>
        <span aria-hidden="true">{look.glyph}</span>{t(`transit.states.${segment.state}`)}
        {segment.notes.includes('viaTunnel') && <span aria-label={t('transit.notes.viaTunnel')}>🛡</span>}
      </span>
      <span className="hidden text-content-muted md:inline" aria-hidden="true">→</span>
    </div>
  );
}

export default function TransitRow({ path }: { path: TransitPath }) {
  const { t } = useTranslation('domains');
  const gaps = new Set(axisBGaps(path));
  return (
    <li className="rounded-lg border border-border p-3 space-y-2 min-w-0" data-testid="transit-row">
      <p className="text-sm font-medium text-content-primary">
        {path.serviceName} <span className="text-xs text-content-muted">· {path.routeType}</span>
      </p>
      {path.unsupported && path.nodes.length === 0
        ? <p className="text-xs text-content-muted" data-testid="transit-unsupported">{t(`transit.unsupported.${path.unsupported}`)}</p>
        : (
          <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center">
            {path.nodes.map((n, i) => (
              <Fragment key={`${n.kind}-${i}`}>
                <NodeChip node={n} />
                {path.segments[i] && <SegmentPill segment={path.segments[i]} gap={gaps.has(i)} />}
              </Fragment>
            ))}
          </div>
        )}
      {path.unsupported === 'noBackend' && <p className="text-xs text-amber-300" data-testid="transit-unsupported">{t('transit.unsupported.noBackend')}</p>}
      {path.wafBypassed && <p className="text-xs text-amber-300" data-testid="transit-waf-bypassed">{t('transit.wafBypassed')}</p>}
    </li>
  );
}
