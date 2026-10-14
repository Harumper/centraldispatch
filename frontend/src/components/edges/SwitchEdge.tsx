// SPDX-License-Identifier: AGPL-3.0-or-later
import { memo, useState } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  useReactFlow,
  EdgeProps,
  Edge,
} from 'reactflow';
import clsx from 'clsx';
import { canvasApi } from '../../services/api';

// Inject keyframes for dash animation (only once)
const STYLE_ID = 'switch-edge-animation';
if (typeof document !== 'undefined' && !document.getElementById(STYLE_ID)) {
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    @keyframes dashmove {
      0% { stroke-dashoffset: 24; }
      100% { stroke-dashoffset: 0; }
    }
  `;
  document.head.appendChild(style);
}

interface SwitchEdgeData {
  enabled?: boolean;
  transitioning?: boolean;
  label?: string;
  onToggle?: (id: string, enabled: boolean) => void;
}

function SwitchEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  markerEnd,
  data,
}: EdgeProps<SwitchEdgeData>) {
  const { setEdges } = useReactFlow();
  const [isHovered, setIsHovered] = useState<boolean>(false);

  // Get connection state from data, default to enabled
  const isEnabled = data?.enabled !== false;
  const isTransitioning = data?.transitioning === true;

  // Calculate the edge path
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  // Handle switch toggle
  const handleToggle = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();

    const newEnabled = !isEnabled;

    // Set transitioning state
    setEdges((edges: Edge[]) =>
      edges.map((edge) =>
        edge.id === id
          ? { ...edge, data: { ...edge.data, transitioning: true } }
          : edge
      )
    );

    // Persist to backend
    try {
      await canvasApi.toggleConnection(id, newEnabled);
    } catch (error) {
      console.error('Failed to persist connection state:', error);
    }

    // Update local state after short delay for visual feedback
    setTimeout(() => {
      setEdges((edges: Edge[]) =>
        edges.map((edge) =>
          edge.id === id
            ? {
                ...edge,
                data: {
                  ...edge.data,
                  enabled: newEnabled,
                  transitioning: false,
                },
                animated: newEnabled, // Only animate when enabled
              }
            : edge
        )
      );

      // Call the onToggle callback if provided
      if (data?.onToggle) {
        data.onToggle(id, newEnabled);
      }
    }, 300);
  };

  // Dynamic styles based on state
  const edgeColor = isEnabled
    ? (style?.stroke as string) || '#0ea5e9'
    : '#6b7280'; // Gray when disabled

  const edgeStyle: React.CSSProperties = {
    ...style,
    stroke: edgeColor,
    strokeWidth: isHovered ? 3 : ((style?.strokeWidth as number) || 2),
    strokeDasharray: '8,4', // Always dashed
    opacity: isEnabled ? 1 : 0.5,
    transition: 'stroke 0.3s ease, opacity 0.3s ease',
    // Animation only when enabled
    animation: isEnabled ? 'dashmove 0.5s linear infinite' : 'none',
  };

  return (
    <>
      {/* The edge path */}
      <BaseEdge
        path={edgePath}
        markerEnd={markerEnd}
        style={edgeStyle}
      />

      {/* Interactive switch on the edge */}
      <EdgeLabelRenderer>
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: 'all',
          }}
          className="nodrag nopan"
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
        >
          {/* Switch container */}
          <button
            onClick={handleToggle}
            disabled={isTransitioning}
            className={clsx(
              'relative flex items-center justify-center',
              'w-12 h-6 rounded-full',
              'border-2 transition-all duration-300',
              'shadow-lg hover:shadow-xl',
              'focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-surface-primary',
              isTransitioning && 'cursor-wait',
              isEnabled
                ? 'bg-emerald-500/20 border-emerald-500 focus:ring-emerald-500'
                : 'bg-surface-tertiary/50 border-gray-500 focus:ring-gray-500'
            )}
            title={isEnabled ? 'Click to disconnect' : 'Click to connect'}
          >
            {/* Switch knob */}
            <div
              className={clsx(
                'absolute w-4 h-4 rounded-full shadow-md',
                'transition-all duration-300 ease-in-out',
                isTransitioning && 'animate-pulse',
                isEnabled
                  ? 'bg-emerald-400 translate-x-3'
                  : 'bg-gray-400 -translate-x-3'
              )}
            >
              {/* Inner glow when enabled */}
              {isEnabled && !isTransitioning && (
                <div className="absolute inset-0 rounded-full bg-emerald-300 animate-ping opacity-50" />
              )}
            </div>

            {/* Status icons */}
            <span
              className={clsx(
                'absolute text-[8px] font-bold transition-opacity duration-300',
                isEnabled ? 'right-1.5 text-emerald-200' : 'left-1.5 text-content-secondary'
              )}
            >
              {isTransitioning ? '...' : isEnabled ? 'ON' : 'OFF'}
            </span>
          </button>

          {/* Connection label (if any) */}
          {data?.label && (
            <div
              className={clsx(
                'absolute -bottom-5 left-1/2 -translate-x-1/2',
                'text-[10px] px-1.5 py-0.5 rounded whitespace-nowrap',
                'bg-surface-secondary/90 border border-border',
                isEnabled ? 'text-neutral' : 'text-content-muted'
              )}
            >
              {data.label}
            </div>
          )}

          {/* Hover tooltip */}
          {isHovered && !isTransitioning && (
            <div
              className={clsx(
                'absolute -top-8 left-1/2 -translate-x-1/2',
                'text-xs px-2 py-1 rounded whitespace-nowrap',
                'bg-surface-primary border border-border-secondary text-content-primary',
                'shadow-lg z-50'
              )}
            >
              {isEnabled ? 'Disconnect' : 'Connect'}
            </div>
          )}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

export default memo(SwitchEdge);
