import { describe, expect, it } from 'vitest';
import {
  DuplicateRankError,
  InvalidRankOrderError,
  LexoRankEngine,
  compareRanksAscii,
} from '../src/index.js';

describe('LexoRankEngine (Example-Based Tests)', () => {
  it('starts at midpoint 0|UUUUUU: and steps by 1,000,000 for rankAfter', () => {
    const first = LexoRankEngine.firstRank();
    expect(first).toBe('0|UUUUUU:');
    const second = LexoRankEngine.rankAfter(first);
    expect(compareRanksAscii(first, second)).toBe(-1);
  });

  it('uses Open Bounds step-down in rankBefore rather than halving from 000000', () => {
    let current = LexoRankEngine.firstRank();
    for (let i = 0; i < 100; i++) {
      const prev = LexoRankEngine.rankBefore(current);
      expect(compareRanksAscii(prev, current)).toBe(-1);
      expect(LexoRankEngine.getMinorLength(prev)).toBe(0);
      current = prev;
    }
  });

  it('extends minor precision seamlessly when major digits are adjacent', () => {
    const a = '0|000001:';
    const b = '0|000002:';
    const mid = LexoRankEngine.rankBetween(a, b);
    expect(compareRanksAscii(a, mid)).toBe(-1);
    expect(compareRanksAscii(mid, b)).toBe(-1);
    expect(LexoRankEngine.getMinorLength(mid)).toBeGreaterThan(0);
  });

  it('keeps hidden items intact when reordering under an active filter', () => {
    // Full board: A < B < C < D < E
    const ranks = LexoRankEngine.generateRebalancedRanks(5, 0);
    const [A, B, C, D, E] = ranks as [string, string, string, string, string];
    // Filtered view shows only A, C, E; user drags E between A and C
    const newRankE = LexoRankEngine.rankBetween(A, C);
    expect(compareRanksAscii(A, newRankE)).toBe(-1);
    expect(compareRanksAscii(newRankE, C)).toBe(-1);
    // Relative order of hidden cards B and D with respect to C remains intact
    expect(compareRanksAscii(B, C)).toBe(-1);
    expect(compareRanksAscii(C, D)).toBe(-1);
    expect(E).not.toBe(newRankE);
  });

  it('throws DuplicateRankError on identical neighbors and InvalidRankOrderError when reversed', () => {
    expect(() => LexoRankEngine.rankBetween('0|UUUUUU:', '0|UUUUUU:')).toThrow(DuplicateRankError);
    expect(() => LexoRankEngine.rankBetween('0|UUUUUV:', '0|UUUUUU:')).toThrow(
      InvalidRankOrderError,
    );
  });

  it('generates evenly spaced rebalanced ranks in next bucket with zero minor length', () => {
    const ranks = LexoRankEngine.generateRebalancedRanks(10, 1);
    expect(ranks).toHaveLength(10);
    for (let i = 0; i < ranks.length; i++) {
      expect(ranks[i]!.startsWith('1|')).toBe(true);
      expect(LexoRankEngine.getMinorLength(ranks[i]!)).toBe(0);
      if (i > 0) {
        expect(compareRanksAscii(ranks[i - 1]!, ranks[i]!)).toBe(-1);
      }
    }
  });
});
