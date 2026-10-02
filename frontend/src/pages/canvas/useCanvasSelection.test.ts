/** Canvas selection: node click → stats selection anchored to the node's DOM wrapper; edge click → flow selection anchored at the click point; exclusive; close clears both (pane click, pan/zoom). */
import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCanvasSelection, nodeAnchor, pointAnchor } from './useCanvasSelection';

const node = { id: 'traefik-i1', type: 'traefikNode', data: { id: 'i1', name: 'master', role: 'MASTER' }, position: { x: 0, y: 0 } };
const edge = { id: 'e1', source: 'a', target: 'b', data: { state: 'healthy', flow: { instanceId: 'm1', instanceName: 'master', filter: { entrypoint: 'websecure' }, title: 'Internet → master', subtitle: 'websecure', links: {} } } };
const click = (x: number, y: number, target?: Element) => ({ clientX: x, clientY: y, currentTarget: target } as unknown as React.MouseEvent);

describe('anchors', () => {
  it('nodeAnchor prefers the React Flow node wrapper, then the event target, then the click point', () => {
    const wrapper = document.createElement('div'); wrapper.className = 'react-flow__node'; wrapper.setAttribute('data-id', 'traefik-i1'); document.body.appendChild(wrapper);
    expect(nodeAnchor(click(1, 2), 'traefik-i1')).toBe(wrapper);
    const other = document.createElement('div');
    expect(nodeAnchor(click(1, 2, other), 'missing')).toBe(other);
    expect(nodeAnchor(click(10, 20), 'missing').getBoundingClientRect()).toMatchObject({ left: 10, top: 20, width: 0 });
    wrapper.remove();
  });
  it('pointAnchor is a zero-size virtual element at the click point with the edge as context', () => {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const a = pointAnchor(click(100, 50, g));
    expect(a.getBoundingClientRect()).toMatchObject({ x: 100, y: 50, left: 100, right: 100, top: 50, bottom: 50, width: 0, height: 0 });
    expect(a.contextElement).toBe(g);
  });
});

describe('useCanvasSelection', () => {
  it('node click → stats (anchored), edge click → flow (anchored) and clears stats, close clears both; non-container node → nothing', () => {
    const { result } = renderHook(() => useCanvasSelection());
    act(() => result.current.onNodeClick(click(5, 5), node as never));
    expect(result.current.stats?.sel).toMatchObject({ instanceId: 'i1', target: 'traefik' });
    expect(result.current.stats?.anchor.getBoundingClientRect().left).toBe(5);
    act(() => result.current.onEdgeClick(click(300, 200), edge as never));
    expect(result.current.flow?.sel).toMatchObject({ filter: { entrypoint: 'websecure' } });
    expect(result.current.flow?.anchor.getBoundingClientRect()).toMatchObject({ left: 300, top: 200 });
    expect(result.current.stats).toBeNull();
    act(() => result.current.onNodeClick(click(5, 5), node as never));
    expect(result.current.flow).toBeNull();
    act(() => result.current.close());
    expect(result.current.stats).toBeNull(); expect(result.current.flow).toBeNull();
    act(() => result.current.onNodeClick(click(0, 0), { ...node, type: 'domainNode' } as never));
    expect(result.current.stats).toBeNull();
  });
});
