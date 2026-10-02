// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas layout metrics — PURE. Rows are derived from node heights instead of a fictitious
 * uniform NODE_H: the height of a row is the tallest node of its layer, and the next row starts
 * below it plus a named gap. Lot 1 feeds DEFAULT_ROW_HEIGHTS (real measurements, recon C);
 * Lot 2 will feed heights measured by React Flow (node.height), same functions.
 *
 * Layer index (see canvasBuildNodes.nodeLayer): 0 internet, 1 master, 2 WAF, 3 dispatcher,
 * 4 domain, 5 service.
 */
export const LAYER_COUNT = 6;

/**
 * Fallback height per layer (px): master/WAF/dispatcher/domain measured in the inspector (recon C);
 * internet and service derived from their card structure (Lot 3) — only the PROVISIONAL layout uses
 * them, measurement takes over as soon as a node is rendered.
 */
export const DEFAULT_ROW_HEIGHTS: readonly number[] = [145, 164, 201, 137, 227, 200];

/** Vertical gaps between consecutive rows (px), named so the geometry reads. */
export const ROW_GAPS = {
  /** internet → master */
  internetToMaster: 160,
  /** master → WAF row: the free corridor the horizontal master bus runs through (bus mid-corridor). */
  masterCorridor: 120,
  /** WAF → dispatcher: enough for a visible vertical hop (was ~8px with real card heights). */
  wafToDispatcher: 48,
  /** dispatcher → domain: wide, domains breathe under their dispatcher. */
  dispatcherToDomain: 180,
  /** domain → service */
  domainToService: 120,
} as const;
export const GAPS: readonly number[] = [ROW_GAPS.internetToMaster, ROW_GAPS.masterCorridor, ROW_GAPS.wafToDispatcher, ROW_GAPS.dispatcherToDomain, ROW_GAPS.domainToService];

/** y[0] = 0, y[i+1] = y[i] + rowHeights[i] + gaps[i]. */
export function computeRowY(rowHeights: readonly number[], gaps: readonly number[]): number[] {
  const y: number[] = [0];
  for (let i = 0; i < rowHeights.length - 1; i++) y.push(y[i] + rowHeights[i] + (gaps[i] ?? 0));
  return y;
}

/** Row height = tallest node of the layer; a layer without a measured node keeps its default. */
export function rowHeightsFrom<N extends { height?: number | null }>(
  nodes: readonly N[],
  layerOf: (node: N) => number,
  defaults: readonly number[] = DEFAULT_ROW_HEIGHTS,
): number[] {
  const heights = [...defaults];
  const seen = new Set<number>();
  for (const n of nodes) {
    if (typeof n.height !== 'number' || n.height <= 0) continue;
    const layer = layerOf(n);
    heights[layer] = seen.has(layer) ? Math.max(heights[layer], n.height) : n.height;
    seen.add(layer);
  }
  return heights;
}

export interface LayoutMetrics {
  rowHeights: number[];
  rowY: number[];
  /** Horizontal master bus: mid-corridor between the master row's bottom and the WAF row. */
  busCenterY: number;
}

export function layoutMetrics(rowHeights: readonly number[] = DEFAULT_ROW_HEIGHTS, gaps: readonly number[] = GAPS): LayoutMetrics {
  const heights = [...rowHeights];
  const rowY = computeRowY(heights, gaps);
  return { rowHeights: heights, rowY, busCenterY: rowY[1] + heights[1] + Math.floor((gaps[1] ?? 0) / 2) };
}
