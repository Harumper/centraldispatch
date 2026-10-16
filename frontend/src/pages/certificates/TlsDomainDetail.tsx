// SPDX-License-Identifier: AGPL-3.0-or-later
/** Maison TLS, level 2 — /certificates/domain/:id: a domain's whole TLS story, read only (TlsDomainBlocks), each block linking to where it is managed. */
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { GlobeAltIcon } from '@heroicons/react/24/outline';
import DetailLayout from '../../components/DetailLayout';
import { useTlsHouse } from './useTlsHouse';
import { CertPill, TerminationPill, WafPill, BackendPill } from './tlsLook';
import TlsDomainBlocks from './TlsDomainBlocks';

export default function TlsDomainDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation(['certificates', 'common']);
  const { views, isLoading } = useTlsHouse();
  const v = views.find((x) => x.domain.id === id);
  const back = { label: t('house.back'), onClick: () => navigate('/certificates') };
  if (isLoading) return <DetailLayout back={back} icon={null} title="" loading />;
  if (!v) return <DetailLayout back={back} icon={null} title="" notFound={{ label: t('common:errors.notFound') }} />;
  return (
    <DetailLayout back={back} card={false} title={v.domain.name} subtitle={t('house.detailSubtitle')}
      icon={<div className="p-3 rounded-xl bg-info-bg"><GlobeAltIcon className="h-7 w-7 text-info" /></div>}
      badges={<span className="inline-flex flex-wrap items-center gap-1.5"><CertPill v={v} /><TerminationPill v={v} /><WafPill v={v} /><BackendPill v={v} /></span>}>
      <TlsDomainBlocks v={v} />
    </DetailLayout>
  );
}
