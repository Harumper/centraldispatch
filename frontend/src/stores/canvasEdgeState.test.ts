import { describe, it, expect } from 'vitest';
import { instanceEdgeState, domainEdgeState, serviceEdgeState, serviceGroupEdgeState, edgeAppearance, EDGE_DOWN_COLOR } from './canvasEdgeState';

describe('canvasEdgeState', () => {
  it('instance: RUNNING healthy, STOPPED/ERROR down, PENDING/missing unknown', () => {
    expect(instanceEdgeState({ status: 'RUNNING' })).toBe('healthy');
    expect(instanceEdgeState({ status: 'STOPPED' })).toBe('down');
    expect(instanceEdgeState({ status: 'ERROR' })).toBe('down');
    expect(instanceEdgeState({ status: 'PENDING' })).toBe('unknown');
    expect(instanceEdgeState(undefined)).toBe('unknown');
  });
  it('domain: no route → down whatever the instance; otherwise follows the instance', () => {
    expect(domainEdgeState({ _count: { routes: 0 } }, { status: 'RUNNING' })).toBe('down');
    expect(domainEdgeState({ routes: [{}] }, { status: 'RUNNING' })).toBe('healthy');
    expect(domainEdgeState({ _count: { routes: 2 } }, { status: 'STOPPED' })).toBe('down');
    expect(domainEdgeState({ _count: { routes: 2 } }, undefined)).toBe('unknown');
  });
  it('service: unreachable backend or OFFLINE → down; ONLINE healthy; else unknown; group = any healthy / all down', () => {
    expect(serviceEdgeState({ status: 'ONLINE', backends: [{ backend: { reachable: false } }] })).toBe('down');
    expect(serviceEdgeState({ status: 'ONLINE' })).toBe('healthy');
    expect(serviceEdgeState({ status: 'OFFLINE' })).toBe('down');
    expect(serviceEdgeState({ status: 'UNKNOWN' })).toBe('unknown');
    expect(serviceGroupEdgeState([{ status: 'OFFLINE' }, { status: 'ONLINE' }])).toBe('healthy');
    expect(serviceGroupEdgeState([{ status: 'OFFLINE' }, { status: 'OFFLINE' }])).toBe('down');
    expect(serviceGroupEdgeState([{ status: 'OFFLINE' }, { status: 'UNKNOWN' }])).toBe('unknown');
    expect(serviceGroupEdgeState([])).toBe('unknown');
  });
  it('appearance: healthy animated in colour; down grey static; unknown colour static', () => {
    expect(edgeAppearance('#0ea5e9', 'healthy')).toEqual({ stroke: '#0ea5e9', animated: true });
    expect(edgeAppearance('#0ea5e9', 'down')).toEqual({ stroke: EDGE_DOWN_COLOR, animated: false });
    expect(edgeAppearance('#0ea5e9', 'unknown')).toEqual({ stroke: '#0ea5e9', animated: false });
  });
});
