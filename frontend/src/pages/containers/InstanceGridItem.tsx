import { useNavigate } from 'react-router-dom';
import { ServerStackIcon } from '@heroicons/react/24/outline';
import DataViewGridItem from '../../components/DataView/DataViewGridItem';
import type { TraefikInstance } from '../../types/models';

export default function InstanceGridItem({ instance: i }: { instance: TraefikInstance }) {
  const navigate = useNavigate();
  const isRunning = i.status === 'RUNNING';

  const badges = [
    {
      label: i.role,
      className: i.role === 'MASTER' ? 'bg-purple-500/20 text-purple-300' : 'bg-blue-500/20 text-blue-300',
    },
    {
      label: i.status,
      className: isRunning ? 'bg-green-500/20 text-green-300' : 'bg-red-500/20 text-red-300',
    },
  ];

  return (
    <DataViewGridItem
      onClick={() => navigate(`/containers/${i.id}`)}
      icon={ServerStackIcon}
      iconColor={i.role === 'MASTER' ? 'text-purple-400' : 'text-blue-400'}
      iconBg={i.role === 'MASTER' ? 'bg-purple-500/20' : 'bg-blue-500/20'}
      borderColor={isRunning ? 'border-green-500/30' : undefined}
      title={i.name}
      badges={badges}
      footerLeft={`${i.domains?.length || 0} domains`}
    />
  );
}
