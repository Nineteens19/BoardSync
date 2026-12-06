import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  LexoRankEngine,
  calculateDropPlacement,
  compareRanksAscii,
  type DropEdge,
  type DropRankItem,
} from '../src/index.js';
import { assertProperty } from './helpers/pbt-config.js';

describe('BoardDropCalculator (Property-Based Tests — PROP-DND-01)', () => {
  it('PROP-DND-01 (2 Drop Targets): card drop above/below preserves strict ASCII order and never corrupts hidden items', () => {
    assertProperty(
      fc.property(
        fc.integer({ min: 2, max: 20 }),
        fc.array(fc.boolean(), { minLength: 2, maxLength: 20 }),
        fc.constantFrom<DropEdge>('top', 'bottom'),
        fc.boolean(),
        fc.boolean(),
        (count, visibilityMask, edge, isCrossCell, withEntropy) => {
          const ranks = LexoRankEngine.generateRebalancedRanks(count, 0);
          const allColumnItems: DropRankItem[] = ranks.map((rankCode, idx) => ({
            id: `card-${idx}`,
            columnId: 'col-target',
            swimlaneId: 'lane-1',
            rankCode,
          }));

          // Pick a subset of visible items (at least 1 target card)
          const visibleCellItems = allColumnItems.filter(
            (_, idx) => idx === 0 || (visibilityMask[idx % visibilityMask.length] ?? false),
          );

          const draggedItem: DropRankItem = isCrossCell
            ? {
                id: 'card-external',
                columnId: 'col-source',
                swimlaneId: 'lane-2',
                rankCode: LexoRankEngine.firstRank(1),
              }
            : allColumnItems[allColumnItems.length - 1]!;

          const eligibleTargets = visibleCellItems.filter((c) => c.id !== draggedItem.id);
          if (eligibleTargets.length === 0) return true;
          const targetCard = eligibleTargets[Math.floor(eligibleTargets.length / 2)]!;

          const result = calculateDropPlacement({
            draggedItem,
            targetColumnId: 'col-target',
            targetSwimlaneId: 'lane-1',
            allColumnItems,
            visibleCellItems,
            targetCardId: targetCard.id,
            closestEdge: edge,
            withEntropy,
          });

          if (!result.changed) {
            // Only valid as NO_OP when same cell and already strictly in target slot
            return !isCrossCell;
          }

          const remaining = allColumnItems
            .filter((item) => item.id !== draggedItem.id)
            .sort((a, b) => compareRanksAscii(a.rankCode, b.rankCode));

          // New rank must never collide with any existing item (visible or hidden)
          if (remaining.some((item) => item.rankCode === result.rankCode)) {
            return false;
          }

          // Check relative placement against targetCard
          if (edge === 'top') {
            if (compareRanksAscii(result.rankCode, targetCard.rankCode) !== -1) {
              return false;
            }
          } else if (compareRanksAscii(targetCard.rankCode, result.rankCode) !== -1) {
            return false;
          }

          // Check strict placement between resolved neighbors (including hidden neighbors!)
          if (result.prevRank && compareRanksAscii(result.prevRank, result.rankCode) !== -1) {
            return false;
          }
          if (result.nextRank && compareRanksAscii(result.rankCode, result.nextRank) !== -1) {
            return false;
          }

          return true;
        },
      ),
    );
  });

  it('PROP-DND-01 (1 Drop Target): cell drop places card after last visible item while preserving hidden items after it', () => {
    assertProperty(
      fc.property(
        fc.integer({ min: 0, max: 15 }),
        fc.array(fc.boolean(), { minLength: 1, maxLength: 15 }),
        fc.boolean(),
        (count, visibilityMask, withEntropy) => {
          const ranks = LexoRankEngine.generateRebalancedRanks(count, 0);
          const allColumnItems: DropRankItem[] = ranks.map((rankCode, idx) => ({
            id: `card-${idx}`,
            columnId: 'col-target',
            swimlaneId: 'lane-1',
            rankCode,
          }));

          const visibleCellItems = allColumnItems.filter(
            (_, idx) => visibilityMask[idx % visibilityMask.length] ?? false,
          );

          const draggedItem: DropRankItem = {
            id: 'card-external',
            columnId: 'col-source',
            swimlaneId: 'lane-1',
            rankCode: LexoRankEngine.firstRank(0),
          };

          const result = calculateDropPlacement({
            draggedItem,
            targetColumnId: 'col-target',
            targetSwimlaneId: 'lane-1',
            allColumnItems,
            visibleCellItems,
            targetCardId: null,
            closestEdge: null,
            withEntropy,
          });

          if (!result.changed || result.dropCase !== 'CELL_CROSS') {
            return false;
          }

          if (allColumnItems.some((item) => item.rankCode === result.rankCode)) {
            return false;
          }

          if (visibleCellItems.length > 0) {
            const lastVisible = visibleCellItems[visibleCellItems.length - 1]!;
            if (compareRanksAscii(lastVisible.rankCode, result.rankCode) !== -1) {
              return false;
            }
            const lastVisibleColIdx = allColumnItems.findIndex((i) => i.id === lastVisible.id);
            const nextHidden = allColumnItems[lastVisibleColIdx + 1];
            if (nextHidden && compareRanksAscii(result.rankCode, nextHidden.rankCode) !== -1) {
              return false;
            }
          }

          return true;
        },
      ),
    );
  });

  it('handles self-drop as a safe NO_OP without modifying rank', () => {
    const item: DropRankItem = {
      id: 'card-1',
      columnId: 'col-1',
      swimlaneId: 'lane-1',
      rankCode: LexoRankEngine.firstRank(0),
    };
    const res = calculateDropPlacement({
      draggedItem: item,
      targetColumnId: 'col-1',
      targetSwimlaneId: 'lane-1',
      allColumnItems: [item],
      visibleCellItems: [item],
      targetCardId: 'card-1',
      closestEdge: 'top',
    });
    expect(res.changed).toBe(false);
    expect(res.dropCase).toBe('NO_OP');
    expect(res.rankCode).toBe(item.rankCode);
  });
});
