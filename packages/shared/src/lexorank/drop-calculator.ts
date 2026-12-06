import { compareRanksAscii, rankBetween } from './index.js';

export type DropEdge = 'top' | 'bottom';

export interface DropRankItem {
  id: string;
  columnId: string | null;
  swimlaneId: string | null;
  rankCode: string;
}

export interface CalculateDropPlacementInput {
  draggedItem: DropRankItem;
  targetColumnId: string;
  targetSwimlaneId: string | null;
  /**
   * ALL active items currently in targetColumnId (including hidden/filtered-out items
   * and items in other swimlanes), in any order.
   */
  allColumnItems: readonly DropRankItem[];
  /**
   * Items currently visible in the target cell (targetColumnId + targetSwimlane).
   */
  visibleCellItems: readonly DropRankItem[];
  /**
   * When dropped onto a specific card (2 drop targets in monitorForElements),
   * specify the target card ID and closest edge ('top' | 'bottom').
   * When dropped onto the cell container directly (1 drop target), omit or pass null.
   */
  targetCardId?: string | null;
  closestEdge?: DropEdge | null;
  withEntropy?: boolean;
}

export interface DropPlacementResult {
  changed: boolean;
  columnId: string;
  swimlaneId: string | null;
  rankCode: string;
  prevRank: string | null;
  nextRank: string | null;
  dropCase: 'CELL_SAME' | 'CELL_CROSS' | 'CARD_SAME' | 'CARD_CROSS' | 'NO_OP';
}

/**
 * Pure filter-safe drop rank calculator handling all 4 `@atlaskit/pragmatic-drag-and-drop`
 * `monitorForElements` cases:
 *   1. 1 drop target (cell) — same cell
 *   2. 1 drop target (cell) — cross cell (different column or swimlane)
 *   3. 2 drop targets (card + cell, edge 'top'|'bottom') — same cell
 *   4. 2 drop targets (card + cell, edge 'top'|'bottom') — cross cell
 *
 * Neighbors are always resolved against `allColumnItems` sorted by ASCII byte order
 * (`COLLATE "C"`), preserving the relative order of hidden/filtered-out cards (`PROP-DND-01`).
 */
export function calculateDropPlacement(input: CalculateDropPlacementInput): DropPlacementResult {
  const {
    draggedItem,
    targetColumnId,
    targetSwimlaneId,
    allColumnItems,
    visibleCellItems,
    targetCardId = null,
    closestEdge = null,
    withEntropy = false,
  } = input;

  const isSameCell =
    draggedItem.columnId === targetColumnId && draggedItem.swimlaneId === targetSwimlaneId;

  // Dropping a card onto itself is always a no-op
  if (targetCardId !== null && targetCardId === draggedItem.id) {
    return {
      changed: false,
      columnId: targetColumnId,
      swimlaneId: targetSwimlaneId,
      rankCode: draggedItem.rankCode,
      prevRank: null,
      nextRank: null,
      dropCase: 'NO_OP',
    };
  }

  // Sort all active items in target column excluding dragged item strictly by COLLATE "C"
  const sortedColumnOthers = [...allColumnItems]
    .filter((item) => item.id !== draggedItem.id)
    .sort((a, b) => compareRanksAscii(a.rankCode, b.rankCode));

  const sortedVisibleOthers = [...visibleCellItems]
    .filter((item) => item.id !== draggedItem.id)
    .sort((a, b) => compareRanksAscii(a.rankCode, b.rankCode));

  let prevRank: string | null = null;
  let nextRank: string | null = null;

  if (targetCardId !== null && closestEdge !== null) {
    // 2 Drop Targets: Card + Cell
    const targetIdx = sortedColumnOthers.findIndex((item) => item.id === targetCardId);
    if (targetIdx === -1) {
      // Fallback to bottom of visible cell if target card vanished
      const lastCol = sortedColumnOthers[sortedColumnOthers.length - 1];
      prevRank = lastCol ? lastCol.rankCode : null;
      nextRank = null;
    } else if (closestEdge === 'top') {
      nextRank = sortedColumnOthers[targetIdx]!.rankCode;
      prevRank = targetIdx > 0 ? sortedColumnOthers[targetIdx - 1]!.rankCode : null;
    } else {
      prevRank = sortedColumnOthers[targetIdx]!.rankCode;
      nextRank =
        targetIdx + 1 < sortedColumnOthers.length
          ? sortedColumnOthers[targetIdx + 1]!.rankCode
          : null;
    }

    // Check if card is already in the exact slot in the same cell
    if (isSameCell) {
      const aboveOk = prevRank === null || compareRanksAscii(prevRank, draggedItem.rankCode) < 0;
      const belowOk = nextRank === null || compareRanksAscii(draggedItem.rankCode, nextRank) < 0;
      if (aboveOk && belowOk) {
        return {
          changed: false,
          columnId: targetColumnId,
          swimlaneId: targetSwimlaneId,
          rankCode: draggedItem.rankCode,
          prevRank,
          nextRank,
          dropCase: 'NO_OP',
        };
      }
    }

    const newRank = rankBetween(prevRank, nextRank, withEntropy);
    return {
      changed: true,
      columnId: targetColumnId,
      swimlaneId: targetSwimlaneId,
      rankCode: newRank,
      prevRank,
      nextRank,
      dropCase: isSameCell ? 'CARD_SAME' : 'CARD_CROSS',
    };
  }

  // 1 Drop Target: Cell container only -> place after last visible item in cell (filter-safe)
  if (sortedVisibleOthers.length === 0) {
    const lastCol = sortedColumnOthers[sortedColumnOthers.length - 1];
    prevRank = lastCol ? lastCol.rankCode : null;
    nextRank = null;
  } else {
    const lastVisible = sortedVisibleOthers[sortedVisibleOthers.length - 1]!;
    const lastVisibleColIdx = sortedColumnOthers.findIndex((item) => item.id === lastVisible.id);
    if (lastVisibleColIdx === -1) {
      const lastCol = sortedColumnOthers[sortedColumnOthers.length - 1];
      prevRank = lastCol ? lastCol.rankCode : null;
      nextRank = null;
    } else {
      prevRank = sortedColumnOthers[lastVisibleColIdx]!.rankCode;
      nextRank =
        lastVisibleColIdx + 1 < sortedColumnOthers.length
          ? sortedColumnOthers[lastVisibleColIdx + 1]!.rankCode
          : null;
    }
  }

  if (isSameCell) {
    const aboveOk = prevRank === null || compareRanksAscii(prevRank, draggedItem.rankCode) < 0;
    const belowOk = nextRank === null || compareRanksAscii(draggedItem.rankCode, nextRank) < 0;
    if (aboveOk && belowOk) {
      return {
        changed: false,
        columnId: targetColumnId,
        swimlaneId: targetSwimlaneId,
        rankCode: draggedItem.rankCode,
        prevRank,
        nextRank,
        dropCase: 'NO_OP',
      };
    }
  }

  const newRank = rankBetween(prevRank, nextRank, withEntropy);
  return {
    changed: true,
    columnId: targetColumnId,
    swimlaneId: targetSwimlaneId,
    rankCode: newRank,
    prevRank,
    nextRank,
    dropCase: isSameCell ? 'CELL_SAME' : 'CELL_CROSS',
  };
}
