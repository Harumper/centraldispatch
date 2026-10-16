// SPDX-License-Identifier: AGPL-3.0-or-later
/** Track 2 brique 5 — next to the posture badge: « verified reachable » or the honesty alert; a click opens the service's Backends tab (its recommendations). */
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

export default function PostureRecoChip({ serviceId, summary }: { serviceId: string; summary: 'alert' | 'upgrade' | null | undefined }) {
  const { t } = useTranslation('services');
  const navigate = useNavigate();
  if (!summary) return null;
  return (
    <button type="button" data-testid="posture-reco-chip" data-reco={summary}
      onClick={(e) => { e.stopPropagation(); navigate(`/services/${serviceId}?tab=backends`); }}
      className={`rounded px-2 py-0.5 text-xs hover:opacity-80 ${summary === 'alert' ? 'badge-danger' : 'badge-info'}`}>
      {t(`reco.chip.${summary}`)}
    </button>
  );
}
