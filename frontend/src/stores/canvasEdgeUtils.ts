// SPDX-License-Identifier: AGPL-3.0-or-later
export interface Position {
  x: number;
  y: number;
}

export interface HandlePair {
  sourceHandle: string;
  targetHandle: string;
}

/**
 * Determine best source/target handles based on relative positions of nodes.
 * Uses simplified handle IDs: top, bottom, left, right.
 */
export const getBestHandles = (sourcePos: Position, targetPos: Position): HandlePair => {
  const dx = targetPos.x - sourcePos.x;
  const dy = targetPos.y - sourcePos.y;

  const isMoreHorizontal = Math.abs(dx) > Math.abs(dy);

  let sourceHandle: string;
  let targetHandle: string;

  if (isMoreHorizontal) {
    if (dx > 0) {
      sourceHandle = 'right';
      targetHandle = 'left';
    } else {
      sourceHandle = 'left';
      targetHandle = 'right';
    }
  } else {
    if (dy > 0) {
      sourceHandle = 'bottom';
      targetHandle = 'top';
    } else {
      sourceHandle = 'top';
      targetHandle = 'bottom';
    }
  }

  return { sourceHandle, targetHandle };
};
